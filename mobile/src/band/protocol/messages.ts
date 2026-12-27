/**
 * Setup (OOBE, service 1) and battery (service 11) messages.
 * Ported from yuriyurin/Fit3-App (GPL-3.0-only): Fit3OobeCodec.kt, Fit3BatteryCodec.kt,
 * Fit3SapCodec.kt (watchInfoRequest, findSoftwareVersion).
 */
import { type Bytes, concat, le16, utf8 } from './bytes';

export const Service = {
  oobe: 1,
  findPhone: 2,
  call: 3,
  location: 4,
  weather: 5,
  watchFace: 6,
  notifications: 7,
  calendar: 8,
  media: 9,
  health: 10,
  settings: 11,
  widgets: 15,
  quickMessages: 18,
  quickPanel: 19,
  apps: 24,
  ota: 30,
} as const;

export const serviceName = (id: number): string =>
  (Object.entries(Service).find(([, v]) => v === id)?.[0] ?? `service${id}`);

export const watchInfoRequest = Uint8Array.of(0x01, 0x04, 0x02, 0, 0, 0, 0x05, 0, 0x0e);
export const deviceStatusRequest = Uint8Array.of(0x02, 0x01, 0x00);
export const userAgreementRequest = Uint8Array.of(0x84, 0x01, 0x01);
export const batteryRequest = Uint8Array.of(0x02);

/** Band language id for English (Fit3Bridge BandLanguages). */
export const LOCALE_EN = 13;

/** InitSettings: locale, roaming off, time (epoch seconds as ASCII), UTC offset, 24h. Also used as "sync time". */
export function initSettingsRequest(opts: {
  epochSeconds: number;
  utcOffsetSeconds: number;
  localeId?: number;
  hour24?: boolean;
}): Bytes {
  const { epochSeconds, utcOffsetSeconds, localeId = LOCALE_EN, hour24 = true } = opts;
  const epoch = utf8(String(Math.floor(epochSeconds)));
  const offset = Math.abs(Math.trunc(utcOffsetSeconds));
  if (offset > 0xffff || localeId < 0 || localeId > 0xffff) throw new RangeError('offset or locale out of range');
  return concat(
    [0x83, 1],
    le16(localeId),
    [2, 0, 3, epoch.length],
    epoch,
    [4, utcOffsetSeconds < 0 ? 1 : 0],
    le16(offset),
    [5, hour24 ? 1 : 0],
  );
}

/** OOBE response 0x41..0x44 → step 1..4, else null. */
export function oobeResponseId(message: Bytes): number | null {
  const h = message[0];
  return h >= 0x41 && h <= 0x44 ? h & 0x3f : null;
}

export function findFirmware(message: Bytes): string | null {
  let ascii = '';
  for (const b of message) ascii += String.fromCharCode(b);
  return /R390[A-Z0-9]{7,12}/.exec(ascii)?.[0] ?? null;
}

export type Battery = { percent: number; charging: boolean };

export function parseBattery(message: Bytes): Battery | null {
  if (message[0] !== 0x42) return null;
  let percent: number | null = null;
  let charging: number | null = null;
  for (let i = 1; i + 1 < message.length; i += 2) {
    if (message[i] === 5 && message[i + 1] <= 100) percent = message[i + 1];
    if (message[i] === 6 && message[i + 1] <= 3) charging = message[i + 1];
  }
  return percent !== null && charging !== null ? { percent, charging: charging !== 0 } : null;
}

/**
 * Media service (9): the band reports its screen state with REQ_MEDIA_CHANGED `01 01 <state>`
 * (0 closed, 1 visible, 2 always-on display). Ported from yuriyurin/Fit3-App Fit3MediaCodec.kt
 * (GPL-3.0-only): "Samsung echoes this state" with RSP_MEDIA_CHANGED (id 23) `57 01 01 <state>`. D-056.
 */
export function mediaChangedState(message: Bytes): number | null {
  if (message.length < 3 || message[0] !== 0x01 || message[1] !== 0x01 || message[2] > 2) return null;
  return message[2];
}

export function mediaChangedReply(state: number): Bytes {
  return Uint8Array.of(0x57, 0x01, 0x01, Math.max(0, Math.min(2, state)));
}
