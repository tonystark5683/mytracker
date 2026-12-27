import { forecastUrl, parseForecast, roundCoord } from '../open-meteo';

const place = { name: 'Testville', region: '', country: 'Country', timezone: 'UTC' };
const t0 = 1_800_000_000;
const sample = {
  timezone: 'Asia/Kolkata',
  current: { time: t0 + 7200, temperature_2m: 21.4, relative_humidity_2m: 60, apparent_temperature: 22, is_day: 1, weather_code: 2, wind_speed_10m: 8 },
  hourly: {
    time: Array.from({ length: 48 }, (_, i) => t0 + i * 3600),
    temperature_2m: Array.from({ length: 48 }, (_, i) => 15 + i / 4),
    precipitation_probability: Array.from({ length: 48 }, (_, i) => (i === 5 ? null : i)),
    weather_code: Array.from({ length: 48 }, () => 61),
    is_day: Array.from({ length: 48 }, (_, i) => (i % 24 < 12 ? 1 : 0)),
  },
  daily: {
    time: Array.from({ length: 8 }, (_, i) => t0 - 86400 + i * 86400),
    temperature_2m_max: [20, 25, 26, 27, 28, 29, 30, 31],
    temperature_2m_min: [10, 11, 12, 13, 14, 15, 16, 17],
    weather_code: [0, 1, 2, 3, 45, 61, 71, 95],
    sunrise: Array.from({ length: 8 }, (_, i) => t0 + i * 86400 + 20000),
    sunset: Array.from({ length: 8 }, (_, i) => t0 + i * 86400 + 60000),
    uv_index_max: [3, 7, 5, 5, 5, 5, 5, 5],
  },
};

describe('Open-Meteo forecast (D-107)', () => {
  it('rounds the position to about 1 km and asks for local time', () => {
    expect(roundCoord(12.971599)).toBe(12.97);
    const url = forecastUrl(12.971599, 77.594566);
    expect(url).toContain('latitude=12.97&longitude=77.59');
    expect(url).toContain('timezone=auto');
    expect(url).not.toContain('12.9715');
  });

  it('uses today (not yesterday), up to 24 hours from an hour ago, and 6 days ahead', () => {
    const f = parseForecast(sample, place, 123);
    expect(f).toMatchObject({ temperature: 21.4, high: 25, low: 11, yesterdayHigh: 20, yesterdayLow: 10, uvIndex: 7, humidity: 60, code: 2, isDay: true, updatedMs: 123 });
    expect(f.place.timezone).toBe('Asia/Kolkata');
    expect(f.hours).toHaveLength(24);
    expect(f.hours[0].time).toBe(t0 + 3600); // an hour before "now"
    expect(f.hours[4].rainPercent).toBe(0); // missing value → 0
    expect(f.days).toHaveLength(6);
    expect(f.days[0]).toEqual({ time: t0, high: 25, low: 11, code: 1 });
    expect(f.sunrise).toBe(t0 + 86400 + 20000);
  });

  it('refuses an incomplete answer', () => {
    expect(() => parseForecast({ ...sample, current: undefined }, place, 0)).toThrow('current');
    expect(() => parseForecast({ ...sample, daily: { ...sample.daily, time: [t0] } }, place, 0)).toThrow('no daily');
  });
});
