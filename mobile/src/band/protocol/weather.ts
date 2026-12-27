/**
 * Weather on the band (service 5, Cycle 8, D-107).
 * Ported from yuriyurin/Fit3-App Fit3WeatherCodec.kt (GPL-3.0-only), which follows Samsung's
 * SAWeatherMessageData.buildMSGData(WEATHER_INFO). Quirks kept from Fit3-App: 2-byte values are
 * little-endian (big-endian 20 °C showed as 5120 °C), 4-byte times are big-endian unix seconds.
 */
import type { Bytes } from './bytes';

export type WeatherHour = { time: number; temperature: number; code: number; isDay: boolean; rainPercent: number };
export type WeatherDay = { time: number; high: number; low: number; code: number };
export type WeatherPlace = { name: string; region: string; country: string; timezone: string };

/** Times are unix seconds, except `updatedMs`. Codes are Open-Meteo / WMO weather codes. */
export type WeatherForecast = {
  place: WeatherPlace;
  updatedMs: number;
  temperature: number;
  feelsLike: number;
  high: number;
  low: number;
  yesterdayHigh: number;
  yesterdayLow: number;
  humidity: number;
  windKmh: number;
  uvIndex: number;
  code: number;
  isDay: boolean;
  sunrise: number;
  sunset: number;
  hours: WeatherHour[];
  days: WeatherDay[];
};

/** The band's weather request: 0 = open/current location, 1 = refresh. Null for anything else. */
export function weatherRequestKind(m: Bytes): 0 | 1 | null {
  if (m.length < 1 || (m[0] & 0x40) !== 0) return null; // must be a request
  const id = m[0] & 0x3f;
  if (id === 0) return 0;
  if (id === 1 && m.length >= 3 && m[2] === 1) return 1;
  return null;
}

/** Samsung WXCode for a WMO weather code. */
export function samsungIcon(wmo: number): number {
  if (wmo === 0) return 0;
  if (wmo === 1 || wmo === 2) return 1;
  if (wmo === 3) return 2;
  if (wmo === 45 || wmo === 48) return 3;
  if ([51, 53, 55, 56, 57, 61, 63, 80, 81].includes(wmo)) return 5;
  if (wmo === 65 || wmo === 82) return 21;
  if (wmo === 66 || wmo === 67) return 16;
  if ([71, 73, 75, 77, 85, 86].includes(wmo)) return 13;
  if ([95, 96, 99].includes(wmo)) return 8;
  return 2;
}

export function uvDescription(index: number): string {
  return index < 3 ? 'Low' : index < 6 ? 'Moderate' : index < 8 ? 'High' : index < 11 ? 'Very high' : 'Extreme';
}

const MAX_BYTES = 980;

/** The WEATHER_INFO reply (Celsius, one place). Throws if it would not fit one message. */
export function weatherResponse(f: WeatherForecast): Bytes {
  const out: number[] = [0xc1, 0, 0]; // variable format, response, WEATHER_INFO (1); count filled in below
  let params = 0;
  const one = (id: number, v: number) => {
    out.push(id, v & 0xff);
    params++;
  };
  const word = (id: number, v: number) => {
    const n = Math.round(v) & 0xffff;
    out.push(id, n & 0xff, (n >>> 8) & 0xff);
    params++;
  };
  const dword = (id: number, v: number) => {
    const n = Math.max(0, Math.floor(v)) >>> 0;
    out.push(id, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
    params++;
  };
  const text = (id: number, s: string) => {
    let b = new TextEncoder().encode(s);
    if (b.length > 80) {
      let end = 80;
      while (end > 0 && (b[end] & 0xc0) === 0x80) end--; // don't cut a character in half
      b = b.subarray(0, end);
    }
    out.push(id, b.length, ...b);
    params++;
  };
  one(8, 0); // TWC-compatible condition indices
  one(6, 0); // Celsius
  one(9, 0); // no Samsung location prompt
  one(10, 1); // location enabled
  one(7, 1); // refresh duration
  one(11, 1); // one place
  one(12, 0); // place index
  one(18, 1); // selected/current place
  text(13, f.place.name);
  text(14, f.place.region);
  text(15, f.place.country);
  one(16, samsungIcon(f.code));
  dword(19, f.updatedMs / 1000);
  word(20, f.temperature);
  word(21, f.high);
  word(22, f.low);
  word(23, f.feelsLike);
  word(24, f.yesterdayHigh);
  word(25, f.yesterdayLow);
  dword(26, f.sunrise);
  dword(27, f.sunset);
  text(28, f.place.timezone);
  one(17, f.isDay ? 1 : 0);
  const hours = f.hours.slice(0, 24);
  one(29, hours.length);
  hours.forEach((h, i) => {
    one(30, i);
    one(34, h.isDay ? 1 : 0);
    dword(31, h.time);
    one(32, samsungIcon(h.code));
    word(33, h.temperature);
    one(35, Math.min(100, Math.max(0, Math.round(h.rainPercent))));
  });
  const days = f.days.slice(0, 6);
  one(36, days.length);
  days.forEach((d, i) => {
    one(37, i);
    dword(38, d.time);
    one(39, samsungIcon(d.code));
    one(40, samsungIcon(d.code));
    one(41, samsungIcon(d.code));
    word(42, d.high);
    word(43, d.low);
  });
  for (let id = 44; id <= 49; id++) word(id, 0); // air quality not available
  word(50, f.uvIndex);
  text(51, uvDescription(f.uvIndex));
  word(52, f.windKmh);
  text(53, '');
  word(54, Math.min(100, Math.max(0, f.humidity)));
  if (out.length > MAX_BYTES) throw new RangeError(`weather message too large: ${out.length}`);
  out[1] = (params >>> 8) & 0xff;
  out[2] = params & 0xff;
  return Uint8Array.from(out);
}
