import { fromHex, hex } from '../bytes';
import { findFirmware, initSettingsRequest, mediaChangedReply, mediaChangedState, oobeResponseId, parseBattery } from '../messages';

describe('setup and battery messages', () => {
  it('builds InitSettings like the published vector (2023-11-14 22:13:20Z, Moscow, locale 57)', () => {
    const msg = initSettingsRequest({ epochSeconds: 1_700_000_000, utcOffsetSeconds: 3 * 3600, localeId: 57 });
    expect(hex(msg)).toBe('830139000200030a313730303030303030300400302a0501');
  });

  it('marks negative UTC offsets and 12-hour time', () => {
    const msg = initSettingsRequest({ epochSeconds: 1, utcOffsetSeconds: -18000, hour24: false });
    const i = msg.indexOf(4, 8);
    expect([...msg.subarray(i, i + 4)]).toEqual([4, 1, 0x50, 0x46]);
    expect([...msg.subarray(-2)]).toEqual([5, 0]);
  });

  it('parses battery 42 05 3a 06 00 as 58%, not charging', () => {
    expect(parseBattery(fromHex('42053a0600'))).toEqual({ percent: 58, charging: false });
    expect(parseBattery(fromHex('42055f0601'))).toEqual({ percent: 95, charging: true });
    expect(parseBattery(fromHex('41053a0600'))).toBeNull();
  });

  it('finds the firmware version in a WatchInfo reply', () => {
    const reply = new TextEncoder().encode('\x41\x01\x0cR390XXU0AZA3\x02\x0bGalaxy Fit3');
    expect(findFirmware(reply)).toBe('R390XXU0AZA3');
  });

  it('maps OOBE responses 0x41..0x44 to steps 1..4', () => {
    expect([0x41, 0x42, 0x43, 0x44, 0x45].map((h) => oobeResponseId(Uint8Array.of(h)))).toEqual([1, 2, 3, 4, null]);
  });
});

describe('media screen state (service 9)', () => {
  it('reads the band\'s REQ_MEDIA_CHANGED state and builds the echo reply', () => {
    expect(mediaChangedState(Uint8Array.of(0x01, 0x01, 0x02))).toBe(2);
    expect(mediaChangedState(Uint8Array.of(0x01, 0x01, 0x01))).toBe(1);
    expect(mediaChangedState(Uint8Array.of(0x01, 0x01, 0x07))).toBeNull();
    expect(mediaChangedState(Uint8Array.of(0x02, 0x01, 0x01))).toBeNull();
    expect(hex(mediaChangedReply(2))).toBe('57010102');
  });
});
