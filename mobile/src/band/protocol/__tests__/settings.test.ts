import { fromHex, hex } from '../bytes';
import { encodeSettingChange, fullSettingsRequest, parseSettingsReply, readBackRequest } from '../settings';
import { allFacesRequest, faceLabel, parseFaceSelection, parseFacesReply, selectFaceRequest } from '../faces';
import { goalObservations, goalsRequest, goalsResult, validGoals } from '../goals';

// Vectors from yuriyurin/Fit3-App Fit3SettingsCodecTest / Fit3ActivityGoalCodecTest and
// GokulArumugam/Fit3Bridge Fit3KitChecks (GPL-3.0-only). The full-settings reply is a real AZA3 capture.

describe('band settings (service 11)', () => {
  const full = Uint8Array.of(
    0x60, 0x16, 0, 0, 1, 0, 2, 0, 3, 1, 4, 1, 5, 1, 0, 6, 1, 0, 7, 10, 8, 1, 9, 0, 10, 1, 11, 0, 12, 0, 13, 1,
    14, 0x3c, 0, 15, 0x14, 0, 16, 0, 0, 17, 1, 0, 18, 0, 0, 19, 1, 20, 0, 21, 1,
  );

  it('reads a captured full-settings reply', () => {
    expect(hex(fullSettingsRequest)).toBe('20');
    expect(parseSettingsReply(full)).toEqual({
      brightness: 10,
      autoBrightness: true,
      alwaysOn: false,
      raiseToWake: true,
      touchToWake: false,
      timeoutSeconds: 60,
      vibration: 0,
      doublePress: 1,
      rightWrist: false,
      buttonOnRight: true,
    });
  });

  it('rejects a truncated full-settings reply', () => {
    expect(parseSettingsReply(full.subarray(0, 20))).toBeNull();
  });

  it('encodes each change like the Samsung plugin', () => {
    expect(hex(encodeSettingChange({ key: 'brightness', value: 3 }))).toBe('050703');
    expect(hex(encodeSettingChange({ key: 'alwaysOn', value: true }))).toBe('060901'); // message 6, not 5
    expect(hex(encodeSettingChange({ key: 'raiseToWake', value: false }))).toBe('060a00');
    expect(hex(encodeSettingChange({ key: 'timeoutSeconds', value: 30 }))).toBe('070e1e00'); // 2-byte setter
    expect(hex(encodeSettingChange({ key: 'doublePress', value: 2 }))).toBe('08110200');
    expect(hex(encodeSettingChange({ key: 'rightWrist', value: true }))).toBe('0a1401');
    expect(hex(encodeSettingChange({ key: 'buttonOnRight', value: false }))).toBe('0a1500');
    expect(hex(encodeSettingChange({ key: 'vibration', value: 1 }))).toBe('030201');
    expect(hex(encodeSettingChange({ key: 'sleepMode', value: true }))).toBe('4b1601'); // sent as a response
    expect(hex(encodeSettingChange({ key: 'theatreMode', value: false }))).toBe('4d1b00');
  });

  it('refuses values the band cannot take', () => {
    expect(() => encodeSettingChange({ key: 'brightness', value: 0 })).toThrow(RangeError);
    expect(() => encodeSettingChange({ key: 'brightness', value: 11 })).toThrow(RangeError);
    expect(() => encodeSettingChange({ key: 'timeoutSeconds', value: 0 })).toThrow(RangeError);
  });

  it('reads single-setting replies (timeout reply is 1 byte)', () => {
    expect(parseSettingsReply(Uint8Array.of(0x47, 0x0e, 0x3c))).toEqual({ timeoutSeconds: 60 });
    expect(parseSettingsReply(Uint8Array.of(0x48, 0x11, 0x02, 0x12, 0x01))).toEqual({ doublePress: 2 });
    expect(parseSettingsReply(Uint8Array.of(0x45, 0x07, 0x04))).toEqual({ brightness: 4 });
    expect(parseSettingsReply(Uint8Array.of(0x46, 0x09, 0x01, 0x0a, 0x00))).toEqual({ alwaysOn: true, raiseToWake: false });
    expect(parseSettingsReply(Uint8Array.of(0x4b, 0x16, 0x01))).toEqual({ sleepMode: true });
    expect(parseSettingsReply(Uint8Array.of(0x4d, 0x1b, 0x00))).toEqual({ theatreMode: false });
  });

  it('leaves the battery reply and requests alone', () => {
    expect(parseSettingsReply(fromHex('42053a0600'))).toBeNull();
    expect(parseSettingsReply(Uint8Array.of(0x05, 0x07, 0x03))).toBeNull();
  });

  it('reads back with read-all-settings; sleep and theatre mode cannot be read', () => {
    expect(hex(readBackRequest('brightness')!)).toBe('20');
    expect(hex(readBackRequest('alwaysOn')!)).toBe('20');
    expect(hex(readBackRequest('timeoutSeconds')!)).toBe('20');
    expect(readBackRequest('sleepMode')).toBeNull();
    expect(readBackRequest('theatreMode')).toBeNull();
  });

  it('ignores the empty ack the band sends after a change', () => {
    expect(parseSettingsReply(Uint8Array.of(0x46))).toEqual({});
    expect(parseSettingsReply(Uint8Array.of(0x47))).toEqual({});
  });
});

describe('watch faces (service 6)', () => {
  const entry = '18080450050130060e77665f6e616d652d303030383000080209000a020b010c00';

  it('reads the installed and all-faces lists', () => {
    expect(hex(allFacesRequest)).toBe('00');
    const installed = parseFacesReply(fromHex('c10301' + entry));
    expect(installed).toEqual([{ id: 80, wireId: 80, style: 2, name: 'wf_name-00080', current: true }]);
    expect(faceLabel(installed![0])).toBe('Face 80');
    const all = parseFacesReply(fromHex('c00050010a02010301' + entry));
    expect(all?.length).toBe(1);
    expect(parseFacesReply(fromHex('410301180204161d03'))?.[0]).toMatchObject({ id: 22, style: 3 });
  });

  it('rejects broken lists', () => {
    expect(parseFacesReply(fromHex('c10302180204160800'))).toBeNull(); // missing entry
    expect(parseFacesReply(fromHex('c1030118020416080000'))).toBeNull(); // trailing data
    expect(parseFacesReply(fromHex('c00016010a02020300'))).toBeNull(); // count mismatch
  });

  it('selects a face and reads the reply', () => {
    expect(hex(selectFaceRequest({ wireId: 22, style: 3 })!)).toBe('0304161d03');
    expect(selectFaceRequest({ wireId: 0, style: 3 })).toBeNull();
    expect(parseFaceSelection(fromHex('4304161d03'))).toEqual({ wireId: 22, style: 3, changed: true });
    expect(parseFaceSelection(fromHex('4304161c03'))).toBeNull();
  });
});

describe('activity goals (health service 10)', () => {
  const uuid = '00112233-4455-6677-8899-aabbccddeeff';
  const updatedMs = 631_152_000_000 + 0x451ea77e * 1000;

  it('matches the Fit3-App goals message', () => {
    const b = goalsRequest({ sequence: 10001, goals: { steps: 6000, activeMinutes: 90, calories: 500 }, updatedMs, offsetMs: 10_800_000, uuid });
    expect(b.length).toBe(162);
    expect(hex(b.subarray(0, 44)).toUpperCase()).toBe(
      '8205E01127090075FFEEDDCCBBAA99887766554433221100057EA71E45067EA71E4517701700000380CBA400',
    );
    expect([b[44], b[83], b[122]]).toEqual([0x7c, 0x7d, 0xa2]);
    expect(hex(b.subarray(156))).toBe('100011001200');
    expect(goalObservations(b)).toEqual({ steps: 6000, calories: 500, activeMinutes: 90 });
  });

  it('checks ranges', () => {
    expect(validGoals({ steps: 10_000, activeMinutes: 30, calories: 500 })).toBe(true);
    expect(validGoals({ steps: 999, activeMinutes: 30, calories: 500 })).toBe(false);
    expect(validGoals({ steps: 10_000, activeMinutes: 20, calories: 500 })).toBe(false);
    expect(() => goalsRequest({ sequence: 1, goals: { steps: 60_000, activeMinutes: 30, calories: 500 }, updatedMs, offsetMs: 0, uuid })).toThrow(RangeError);
  });

  it('reads only the reply to our own sequence', () => {
    const ok = fromHex('42' + '02' + 'e0' + '1127' + '040201' + '01');
    expect(goalsResult(ok, 10001)).toBe(true);
    expect(goalsResult(ok, 10002)).toBeNull();
    expect(goalsResult(fromHex('42'), 10001)).toBeNull();
    expect(goalsResult(fromHex('42' + '02' + 'e0' + '1127' + '040201' + '02'), 10001)).toBe(false);
    expect(goalsResult(fromHex('c2' + '03' + 'e0' + '1127' + '040201' + '01' + '05' + '02' + 'abcd'), 10001)).toBe(true);
    expect(goalsResult(fromHex('82' + '02' + 'e0' + '1127' + '040201' + '01'), 10001)).toBeNull();
  });

  it('ignores SYNC_DATA that is not about goals', () => {
    expect(goalObservations(fromHex('8202e0090007000000'))).toEqual({});
  });
});
