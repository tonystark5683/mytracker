/**
 * Forecast from Open-Meteo (free, no account), for the band's weather screen (Cycle 8, D-107).
 * Request and parsing follow yuriyurin/Fit3-App Fit3WeatherRepository.kt. Coordinates are rounded to
 * 2 decimals (about 1 km) before they leave the phone: weather doesn't need more.
 */
import type { WeatherForecast, WeatherPlace } from '../band/protocol/weather';

export const roundCoord = (v: number) => Math.round(v * 100) / 100;

export function forecastUrl(lat: number, lon: number): string {
  return (
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${roundCoord(lat)}&longitude=${roundCoord(lon)}` +
    '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m' +
    '&hourly=temperature_2m,precipitation_probability,weather_code,is_day' +
    '&daily=temperature_2m_max,temperature_2m_min,weather_code,sunrise,sunset,uv_index_max' +
    '&timezone=auto&timeformat=unixtime&past_days=1&forecast_days=7'
  );
}

type Json = Record<string, unknown>;
const arr = (o: Json, k: string): number[] => {
  const v = o[k];
  if (!Array.isArray(v)) throw new Error(`Open-Meteo: missing ${k}`);
  return v.map((x) => (typeof x === 'number' ? x : NaN));
};
const num = (o: Json, k: string): number => {
  const v = o[k];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`Open-Meteo: missing ${k}`);
  return v;
};
const obj = (o: Json, k: string): Json => {
  const v = o[k];
  if (!v || typeof v !== 'object') throw new Error(`Open-Meteo: missing ${k}`);
  return v as Json;
};

/** Turn Open-Meteo's answer (unixtime, past_days=1) into the band's forecast. Throws on a bad answer. */
export function parseForecast(root: Json, place: WeatherPlace, nowMs: number): WeatherForecast {
  const current = obj(root, 'current');
  const hourly = obj(root, 'hourly');
  const daily = obj(root, 'daily');
  const now = num(current, 'time');
  const hourTimes = arr(hourly, 'time');
  const hTemp = arr(hourly, 'temperature_2m');
  const hCode = arr(hourly, 'weather_code');
  const hDay = arr(hourly, 'is_day');
  const hRain = arr(hourly, 'precipitation_probability');
  const hours = hourTimes
    .map((time, i) => ({ time, i }))
    .filter(({ time }) => time >= now - 3600)
    .slice(0, 24)
    .map(({ time, i }) => ({ time, temperature: hTemp[i], code: hCode[i], isDay: hDay[i] === 1, rainPercent: Number.isFinite(hRain[i]) ? hRain[i] : 0 }));
  const dayTimes = arr(daily, 'time');
  if (dayTimes.length < 2) throw new Error('Open-Meteo: no daily forecast');
  const dMax = arr(daily, 'temperature_2m_max');
  const dMin = arr(daily, 'temperature_2m_min');
  const dCode = arr(daily, 'weather_code');
  const uv = arr(daily, 'uv_index_max');
  const sunrise = arr(daily, 'sunrise');
  const sunset = arr(daily, 'sunset');
  const today = 1; // past_days=1: index 0 is yesterday
  return {
    place: { ...place, timezone: typeof root.timezone === 'string' ? root.timezone : place.timezone },
    updatedMs: nowMs,
    temperature: num(current, 'temperature_2m'),
    feelsLike: num(current, 'apparent_temperature'),
    high: dMax[today],
    low: dMin[today],
    yesterdayHigh: dMax[0],
    yesterdayLow: dMin[0],
    humidity: num(current, 'relative_humidity_2m'),
    windKmh: num(current, 'wind_speed_10m'),
    uvIndex: Number.isFinite(uv[today]) ? uv[today] : 0,
    code: num(current, 'weather_code'),
    isDay: num(current, 'is_day') === 1,
    sunrise: sunrise[today],
    sunset: sunset[today],
    hours,
    days: dayTimes.slice(1, 7).map((time, k) => ({ time, high: dMax[k + 1], low: dMin[k + 1], code: dCode[k + 1] })),
  };
}

export async function fetchForecast(lat: number, lon: number, place: WeatherPlace, fetchFn: typeof fetch = fetch): Promise<WeatherForecast> {
  const res = await fetchFn(forecastUrl(lat, lon));
  if (!res.ok) throw new Error(`Open-Meteo: HTTP ${res.status}`);
  return parseForecast((await res.json()) as Json, place, Date.now());
}
