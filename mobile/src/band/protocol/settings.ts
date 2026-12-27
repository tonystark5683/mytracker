/**
 * Band settings (service 11, Cycle 7).
 * Message and parameter ids ported from yuriyurin/Fit3-App Fit3SettingsCodec.kt and SaMessageCodec.kt
 * (GPL-3.0-only), which were recovered from Samsung's Fit3 plugin and tested on firmware R390XXU0AZA3.
 *
 * Samsung "SAMessageData" header byte: bit 7 = format (0 fixed), bit 6 = type (0 request, 1 response),
 * bits 0-5 = message id. Parameters are <id><value>; most values are 1 byte, some 2 bytes little-endian.
 */
import { type Bytes, concat, le16, readLe16 } from './bytes';

export const SettingsMessage = {
  battery: 2,
  vibration: 3,
  brightness: 5,
  display: 6,
  displayList: 7,
  advanced: 8,
  orientation: 10,
  sleepMode: 11,
  theatreMode: 13,
  fullSettings: 32,
} as const;

const P = {
  vibration: 2,
  brightness: 7,
  autoBrightness: 8,
  alwaysOn: 9,
  raiseToWake: 10,
  touchToWake: 11,
  timeout: 14,
  doublePress: 17,
  rightWrist: 20,
  buttonOnRight: 21,
  sleepMode: 22,
  theatreMode: 27,
} as const;

/** What the band reported. A missing key means "not known yet". */
export type BandSettings = {
  /** Level 1–10 (not percent). */
  brightness?: number;
  autoBrightness?: boolean;
  alwaysOn?: boolean;
  raiseToWake?: boolean;
  touchToWake?: boolean;
  timeoutSeconds?: number;
  /** Raw value of the vibration-intensity setting (0 or 1; which is "strong" is checked on the band). */
  vibration?: number;
  /** Raw id of the double-press action; names are learned from the band (D-084). */
  doublePress?: number;
  rightWrist?: boolean;
  buttonOnRight?: boolean;
  sleepMode?: boolean;
  theatreMode?: boolean;
};

export type SettingChange =
  | { key: 'brightness'; value: number }
  | { key: 'autoBrightness' | 'alwaysOn' | 'raiseToWake' | 'touchToWake'; value: boolean }
  | { key: 'timeoutSeconds'; value: number }
  | { key: 'vibration'; value: number }
  | { key: 'doublePress'; value: number }
  | { key: 'rightWrist' | 'buttonOnRight'; value: boolean }
  | { key: 'sleepMode' | 'theatreMode'; value: boolean };

/** Screen timeouts the Fit3 offers (Fit3-App); 60 s was also seen in a real band's settings. */
export const SCREEN_TIMEOUTS = [4, 7, 10, 15, 30, 60] as const;

const request = (id: number, ...params: number[][]): Bytes => concat([id & 0x3f], ...params);
const response = (id: number, ...params: number[][]): Bytes => concat([0x40 | (id & 0x3f)], ...params);
const byteParam = (id: number, v: number): number[] => [id, v & 0xff];
const boolParam = (id: number, on: boolean): number[] => [id, on ? 1 : 0];
const shortParam = (id: number, v: number): number[] => [id, ...le16(v)];

export const fullSettingsRequest = request(SettingsMessage.fullSettings);

/** The bytes that change one setting on the band. Throws for a value the band can't take. */
export function encodeSettingChange(c: SettingChange): Bytes {
  switch (c.key) {
    case 'brightness':
      if (!Number.isInteger(c.value) || c.value < 1 || c.value > 10) throw new RangeError('brightness 1–10');
      return request(SettingsMessage.brightness, byteParam(P.brightness, c.value));
    case 'autoBrightness':
    case 'alwaysOn':
    case 'raiseToWake':
    case 'touchToWake':
      // Message 6 for these; message 5 is acked by the band but changes nothing (Fit3-App note).
      return request(SettingsMessage.display, boolParam(P[c.key], c.value));
    case 'timeoutSeconds':
      if (!Number.isInteger(c.value) || c.value < 1 || c.value > 255) throw new RangeError('timeout 1–255 s');
      return request(SettingsMessage.displayList, shortParam(P.timeout, c.value)); // 2-byte setter
    case 'vibration':
      return request(SettingsMessage.vibration, boolParam(P.vibration, c.value !== 0));
    case 'doublePress':
      if (!Number.isInteger(c.value) || c.value < 0 || c.value > 0xffff) throw new RangeError('double-press id');
      return request(SettingsMessage.advanced, shortParam(P.doublePress, c.value));
    case 'rightWrist':
    case 'buttonOnRight':
      return request(SettingsMessage.orientation, boolParam(P[c.key], c.value));
    case 'sleepMode':
      // Samsung sends mode state as a response-type message, not a request. On the owner's band
      // (AZA3, 2026-12-27) neither mode turned on, so the app doesn't offer them (D-086).
      return response(SettingsMessage.sleepMode, boolParam(P.sleepMode, c.value));
    case 'theatreMode':
      return response(SettingsMessage.theatreMode, boolParam(P.theatreMode, c.value));
  }
}

/**
 * The request that shows the current value of `key` after a change, or null if the band can't tell us.
 * On the owner's band (2026-12-27 log) the single requests (05, 06, 07, 03) answer with an empty ack
 * (46, 47, 43 …), so everything is read back with "read all settings" (20). Sleep and theatre mode
 * aren't in that reply and 0b/0d get no answer: those can only be checked on the band.
 */
export function readBackRequest(key: SettingChange['key']): Bytes | null {
  return key === 'sleepMode' || key === 'theatreMode' ? null : fullSettingsRequest;
}

/** Params 5, 6 and 14–18 are 2 bytes in the full-settings reply; the rest are 1 byte. */
const FULL_SHORT = new Set([5, 6, 14, 15, 16, 17, 18]);

function parseFull(m: Bytes): Map<number, number> | null {
  if (m.length < 2 || m[1] < 1 || m[1] > 64) return null;
  const out = new Map<number, number>();
  let i = 2;
  for (let n = 0; n < m[1]; n++) {
    if (i >= m.length) return null;
    const id = m[i++];
    if (FULL_SHORT.has(id)) {
      const v = readLe16(m, i);
      if (v === null) return null;
      out.set(id, v);
      i += 2;
    } else {
      if (i >= m.length) return null;
      out.set(id, m[i++]);
    }
  }
  return out;
}

/** 1-byte params of a single-setting reply; unknown bytes are skipped (as Fit3-App does). */
function byteParams(m: Bytes, wanted: number[]): Map<number, number> {
  const out = new Map<number, number>();
  let i = 1;
  while (i + 1 < m.length) {
    if (wanted.includes(m[i])) {
      out.set(m[i], m[i + 1]);
      i += 2;
    } else i++;
  }
  return out;
}

function fromParams(p: Map<number, number>): BandSettings {
  const s: BandSettings = {};
  const num = (id: number) => p.get(id);
  const bool = (id: number) => (p.has(id) ? p.get(id) !== 0 : undefined);
  const put = <K extends keyof BandSettings>(k: K, v: BandSettings[K] | undefined) => {
    if (v !== undefined) s[k] = v;
  };
  put('brightness', num(P.brightness));
  put('autoBrightness', bool(P.autoBrightness));
  put('alwaysOn', bool(P.alwaysOn));
  put('raiseToWake', bool(P.raiseToWake));
  put('touchToWake', bool(P.touchToWake));
  put('timeoutSeconds', num(P.timeout));
  put('vibration', num(P.vibration));
  put('doublePress', num(P.doublePress));
  put('rightWrist', bool(P.rightWrist));
  put('buttonOnRight', bool(P.buttonOnRight));
  put('sleepMode', bool(P.sleepMode));
  put('theatreMode', bool(P.theatreMode));
  return s;
}

/**
 * Settings found in a service-11 reply, or null if it isn't a settings reply (the battery reply 0x42
 * is not one: parseBattery handles it).
 */
export function parseSettingsReply(m: Bytes): BandSettings | null {
  if (m.length < 1 || (m[0] & 0xc0) !== 0x40) return null; // fixed format, response type
  switch (m[0] & 0x3f) {
    case SettingsMessage.fullSettings: {
      const p = parseFull(m);
      return p ? fromParams(p) : null;
    }
    case SettingsMessage.brightness:
      return fromParams(byteParams(m, [P.brightness]));
    case SettingsMessage.display:
      return fromParams(byteParams(m, [P.autoBrightness, P.alwaysOn, P.raiseToWake, P.touchToWake]));
    case SettingsMessage.displayList:
      return fromParams(byteParams(m, [P.timeout])); // 1 byte in the reply although the setter sends 2
    case SettingsMessage.vibration:
      return fromParams(byteParams(m, [P.vibration]));
    case SettingsMessage.advanced:
      return fromParams(byteParams(m, [P.doublePress]));
    case SettingsMessage.orientation:
      return fromParams(byteParams(m, [P.rightWrist, P.buttonOnRight]));
    case SettingsMessage.sleepMode:
      return fromParams(byteParams(m, [P.sleepMode]));
    case SettingsMessage.theatreMode:
      return fromParams(byteParams(m, [P.theatreMode]));
    default:
      return null;
  }
}
