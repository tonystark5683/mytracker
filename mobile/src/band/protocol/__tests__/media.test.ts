import { fromHex, hex } from '../bytes';
import {
  appCountResponse, appInfoResponse, capabilityResponse, IPHONE_PLAYER, MediaRequest, mediaRequestId, metadataResponse,
  parseRemoteControl, Playback, playbackStateResponse, volumeInfoResponse,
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
});
