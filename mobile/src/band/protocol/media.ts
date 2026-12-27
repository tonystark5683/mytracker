/**
 * Music on the band (service 9 "media", Cycle 8, D-108).
 * Message and parameter ids ported from yuriyurin/Fit3-App Fit3MediaCodec.kt (GPL-3.0-only), recovered
 * from Samsung's SAMusicProviderImpl. iOS doesn't let apps read another app's song, so MyTracker
 * announces one player, "iPhone music", with only playing/paused; the band's buttons are passed on.
 */
import { type Bytes, concat, le32 } from './bytes';
import { truncateUtf8 } from './alerts';

export const MediaRequest = {
  mediaChanged: 1,
  metadata: 2,
  playbackState: 3,
  remoteControl: 4,
  capability: 5,
  volumeInfo: 6,
  volumeControl: 7,
  appInfo: 8,
} as const;

const RSP = { metadata: 17, playbackState: 18, capability: 20, volumeInfo: 21, appInfo: 22, mediaChanged: 23, appCount: 24 } as const;

export const Playback = { stopped: 1, paused: 2, playing: 3 } as const;
export type RemoteAction = 'stop' | 'playPause' | 'previous' | 'next';
const REMOTE: Record<number, RemoteAction> = { 1: 'stop', 2: 'playPause', 3: 'previous', 4: 'next' };

export const IPHONE_PLAYER = { appId: 'mytracker.iphone.music', title: 'iPhone music' };

/** Request id of a band → phone media message (request type only), or null. */
export function mediaRequestId(m: Bytes): number | null {
  return m.length >= 1 && (m[0] & 0x40) === 0 ? m[0] & 0x3f : null;
}

/**
 * A button on the band's music screen. The band sends RELEASED (1) and PRESSED (2) for one press;
 * only PRESSED counts (Fit3-App: acting on both skipped two tracks).
 */
export function parseRemoteControl(m: Bytes): RemoteAction | null {
  if (mediaRequestId(m) !== MediaRequest.remoteControl) return null;
  let action: RemoteAction | null = null;
  let key = 2;
  for (let i = 1; i + 1 < m.length; i += 2) {
    if (m[i] === 1) action = REMOTE[m[i + 1]] ?? null;
    else if (m[i] === 2) key = m[i + 1];
  }
  return action && key === 2 ? action : null;
}

const str = (id: number, s: string, max = 255) => {
  const b = truncateUtf8(s, max);
  return concat([id, b.length], b);
};
const long = (id: number, v: number) => {
  const lo = Math.max(0, v) % 0x1_0000_0000;
  const hi = Math.floor(Math.max(0, v) / 0x1_0000_0000);
  return [id, ...le32(lo), ...le32(hi)];
};
/** −1 as a signed 64-bit (no active queue item). */
const minusOne = (id: number) => [id, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
const variable = (id: number, ...params: (Bytes | number[])[]) => concat([0xc0 | id, params.length], ...params);
const fixed = (id: number, ...params: number[][]) => concat([0x40 | id, params.length], ...params);

/** "There is a player": sent before metadata, otherwise the band may ignore the track. */
export const appCountResponse = (appId = IPHONE_PLAYER.appId) => variable(RSP.appCount, [1, appId ? 1 : 0], str(2, appId));

export const metadataResponse = (title = IPHONE_PLAYER.title, artist = '') =>
  variable(RSP.metadata, long(1, 0), str(2, title, 100), str(3, artist, 100), str(4, ''), str(5, IPHONE_PLAYER.appId));

export const playbackStateResponse = (state: number) =>
  variable(RSP.playbackState, [1, Math.min(3, Math.max(1, state))], long(2, 0), minusOne(4), str(3, IPHONE_PLAYER.appId));

export const appInfoResponse = () => variable(RSP.appInfo, str(1, IPHONE_PLAYER.appId), str(2, IPHONE_PLAYER.title, 100), str(3, ''));

/** The band's sound slider works in steps; the iPhone's 0..1 volume is shown as 0..16 (D-110). */
export const VOLUME_STEPS = 16;

export type VolumeAction = 'set' | 'up' | 'down' | 'muteOn' | 'muteOff';
export type VolumeCommand = { action: VolumeAction; value: number | null };
const VOLUME: Record<number, VolumeAction> = { 1: 'set', 2: 'up', 3: 'down', 4: 'muteOn', 5: 'muteOff' };

/**
 * The band's sound slider: `07 01 <action> [02 <value LE32>]` (Fit3-App parseVolumeControl). One message per
 * slider step; the owner's band sends `07 01 02 02 01000000` (up 1) and `07 01 03 …` (down 1).
 */
export function parseVolumeControl(m: Bytes): VolumeCommand | null {
  if (mediaRequestId(m) !== MediaRequest.volumeControl || m.length < 3 || m[1] !== 1) return null;
  const action = VOLUME[m[2]];
  if (!action) return null;
  let value: number | null = null;
  if (m.length >= 4 && m[3] === 2) {
    value = m.length >= 8 ? (m[4] | (m[5] << 8) | (m[6] << 16)) + m[7] * 0x1000000 : m.length >= 5 ? m[4] : null;
  }
  return { action, value };
}

/** The new volume step (0..16) for a slider command; muteOff goes back to the level before mute (at least 1). */
export function volumeTarget(current: number, cmd: VolumeCommand, beforeMute: number): number {
  const clamp = (v: number) => Math.min(VOLUME_STEPS, Math.max(0, Math.round(v)));
  switch (cmd.action) {
    case 'up': return clamp(current + 1);
    case 'down': return clamp(current - 1);
    case 'set': return cmd.value === null ? clamp(current) : clamp(cmd.value);
    case 'muteOn': return 0;
    case 'muteOff': return Math.max(1, clamp(beforeMute));
  }
}

/** Volume scale for the band's screen: 16 steps, no loudness warning (max as the warning level). */
export const capabilityResponse = (max = VOLUME_STEPS) => fixed(RSP.capability, [1, ...le32(max)], [2, ...le32(max)]);
export const volumeInfoResponse = (volume: number) => fixed(RSP.volumeInfo, [1, ...le32(Math.max(0, Math.round(volume)))], [2, 2]);
