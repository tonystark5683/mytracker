import { fromHex, hex } from '../bytes';
import {
  appCountResponse, appInfoResponse, capabilityResponse, IPHONE_PLAYER, MediaRequest, mediaRequestId, metadataResponse,
  parseRemoteControl, parseVolumeControl, Playback, playbackStateResponse, VOLUME_STEPS, volumeInfoResponse, volumeTarget,
} from '../media';

// Ids and layouts from yuriyurin/Fit3-App Fit3MediaCodec.kt (GPL-3.0).
const appHex = Buffer.from(IPHONE_PLAYER.appId).toString('hex');
const len = (s: string) => Buffer.byteLength(s).toString(16).padStart(2, '0');

describe('media (service 9)', () => {
  it('reads request ids, only from requests', () => {
    expect(mediaRequestId(fromHex('010101'))).toBe(MediaRequest.mediaChanged);
    expect(mediaRequestId(fromHex('02'))).toBe(MediaRequest.metadata);
    expect(mediaRequestId(fromHex('57010101'))).toBeNull();
  });

  it('acts on PRESSED only, and maps the buttons', () => {
    expect(parseRemoteControl(fromHex('04' + '0102' + '0202'))).toBe('playPause');
    expect(parseRemoteControl(fromHex('04' + '0102' + '0201'))).toBeNull(); // released
    expect(parseRemoteControl(fromHex('04' + '0104'))).toBe('next'); // no key state = pressed
    expect(parseRemoteControl(fromHex('04' + '0103' + '0202'))).toBe('previous');
    expect(parseRemoteControl(fromHex('04' + '0109' + '0202'))).toBeNull();
  });

  it('announces one player before the track', () => {
    expect(hex(appCountResponse())).toBe('d8' + '02' + '0101' + '02' + len(IPHONE_PLAYER.appId) + appHex);
  });

  it('sends "iPhone music" as the track, no duration', () => {
    const h = hex(metadataResponse());
    expect(h.startsWith('d1' + '05' + '01' + '0000000000000000')).toBe(true);
    expect(h).toContain('02' + len('iPhone music') + Buffer.from('iPhone music').toString('hex'));
    expect(h.endsWith('05' + len(IPHONE_PLAYER.appId) + appHex)).toBe(true);
  });

  it('sends playing / paused with no queue item', () => {
    expect(hex(playbackStateResponse(Playback.playing))).toBe(
      'd2' + '04' + '0103' + '02' + '0000000000000000' + '04' + 'ffffffffffffffff' + '03' + len(IPHONE_PLAYER.appId) + appHex,
    );
    expect(hex(playbackStateResponse(9)).slice(4, 8)).toBe('0103'); // clamped
  });

  it('answers app info, capability and volume', () => {
    expect(hex(appInfoResponse()).startsWith('d603')).toBe(true);
    expect(hex(capabilityResponse())).toBe('5402' + '0110000000' + '0210000000');
    expect(hex(volumeInfoResponse(8))).toBe('5502' + '0108000000' + '0202');
  });

  it('reads the band\'s sound slider (owner\'s band, 2026-12-27: 02 up, 03 down, step 1)', () => {
    expect(parseVolumeControl(fromHex('0701020201000000'))).toEqual({ action: 'up', value: 1 });
    expect(parseVolumeControl(fromHex('0701030201000000'))).toEqual({ action: 'down', value: 1 });
    expect(parseVolumeControl(fromHex('07010102090000'.padEnd(16, '0')))).toEqual({ action: 'set', value: 9 });
    expect(parseVolumeControl(fromHex('070104'))).toEqual({ action: 'muteOn', value: null });
    expect(parseVolumeControl(fromHex('0701090201000000'))).toBeNull(); // unknown action
    expect(parseVolumeControl(fromHex('0401020202'))).toBeNull(); // a music button, not volume
  });

  it('works out the new volume step (0..16), mute remembers the level', () => {
    expect(VOLUME_STEPS).toBe(16);
    expect(volumeTarget(8, { action: 'up', value: 1 }, 0)).toBe(9);
    expect(volumeTarget(16, { action: 'up', value: 1 }, 0)).toBe(16);
    expect(volumeTarget(0, { action: 'down', value: 1 }, 0)).toBe(0);
    expect(volumeTarget(8, { action: 'set', value: 12 }, 0)).toBe(12);
    expect(volumeTarget(8, { action: 'set', value: 99 }, 0)).toBe(16);
    expect(volumeTarget(8, { action: 'muteOn', value: null }, 0)).toBe(0);
    expect(volumeTarget(0, { action: 'muteOff', value: null }, 6)).toBe(6);
    expect(volumeTarget(0, { action: 'muteOff', value: null }, 0)).toBe(1);
  });
});
