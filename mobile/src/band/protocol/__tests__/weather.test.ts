import { fromHex, hex } from '../bytes';
import { samsungIcon, uvDescription, weatherRequestKind, weatherResponse, type WeatherForecast } from '../weather';

// Layout from yuriyurin/Fit3-App Fit3WeatherCodec.kt (GPL-3.0). Made-up place and values.
const f: WeatherForecast = {
  place: { name: 'Testville', region: 'Region', country: 'Country', timezone: 'UTC' },
  updatedMs: 1_800_000_000_000,
  temperature: 20,
  feelsLike: 19.6,
  high: 24,
  low: -3,
  yesterdayHigh: 22,
  yesterdayLow: 10,
  humidity: 55,
  windKmh: 12.4,
  uvIndex: 6.2,
  code: 3,
  isDay: true,
  sunrise: 1_800_000_000,
  sunset: 1_800_040_000,
  hours: Array.from({ length: 30 }, (_, i) => ({ time: 1_800_000_000 + i * 3600, temperature: 20 + i * 0.1, code: 61, isDay: i < 10, rainPercent: 140 })),
  days: Array.from({ length: 8 }, (_, i) => ({ time: 1_800_000_000 + i * 86400, high: 25, low: 15, code: 95 })),
};

describe('weather (service 5)', () => {
  it('reads the band requests', () => {
    expect(weatherRequestKind(fromHex('00'))).toBe(0);
    expect(weatherRequestKind(fromHex('010101'))).toBe(1);
    expect(weatherRequestKind(fromHex('010100'))).toBeNull();
    expect(weatherRequestKind(fromHex('c1'))).toBeNull(); // a response, not a request
  });

  it('maps WMO codes to Samsung icons', () => {
    expect([0, 2, 3, 45, 61, 65, 66, 71, 95, 999].map(samsungIcon)).toEqual([0, 1, 2, 3, 5, 21, 16, 13, 8, 2]);
    expect([1, 4, 7, 9, 12].map(uvDescription)).toEqual(['Low', 'Moderate', 'High', 'Very high', 'Extreme']);
  });

  it('builds the reply: header, count, little-endian temperatures, big-endian times', () => {
    const b = weatherResponse(f);
    const h = hex(b);
    expect(h.startsWith('c1')).toBe(true);
    // 8 flags + 3 texts + icon + updated + 6 temps + 2 sun + tz + isDay + (1 + 24×6) hours + (1 + 6×7) days + 6 AQI + 5 tail
    const params = 8 + 3 + 1 + 1 + 6 + 2 + 1 + 1 + (1 + 24 * 6) + (1 + 6 * 7) + 6 + 5;
    expect(b[1] * 256 + b[2]).toBe(params);
    expect(h).toContain('0800' + '0600' + '0900' + '0a01' + '0701' + '0b01' + '0c00' + '1201');
    expect(h).toContain('0d09' + Buffer.from('Testville').toString('hex'));
    expect(h).toContain('141400'); // 20: temperature 20 → 14 00 (little-endian)
    expect(h).toContain('16fdff'); // 22: low −3 → fd ff
    expect(h).toContain('136b49d200'); // updated 1,800,000,000 s big-endian = 6b 49 d2 00
    expect(h).toContain('2364'); // rain clamped to 100 (0x64)
    expect(b.length).toBeLessThanOrEqual(980);
  });

  it('keeps 24 hours and 6 days at most', () => {
    const b = weatherResponse(f);
    const h = hex(b);
    expect(h).toContain('1d18'); // 29: 24 hours
    expect(h).toContain('2406'); // 36: 6 days
  });

  it('cuts long place names without breaking a character', () => {
    const long = weatherResponse({ ...f, place: { ...f.place, name: 'é'.repeat(60) } });
    // Header (3 bytes) + 8 one-byte params (16 bytes), then id 13 = place name.
    expect(long[19]).toBe(13);
    expect(long[20]).toBe(80); // 40 two-byte characters
  });
});
