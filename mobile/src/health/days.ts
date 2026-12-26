/** Local-time day helpers for the screens (the store works with plain millisecond ranges). */
export function startOfDay(ms: number, offsetDays = 0): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d.getTime();
}

/** n+1 boundaries for the n days ending with the day of `ms` (oldest first). */
export function lastDays(ms: number, n: number): number[] {
  return Array.from({ length: n + 1 }, (_, i) => startOfDay(ms, i - n + 1));
}

export const weekdayShort = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'narrow' });
export const weekdayLong = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
export const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const hm = (min: number) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
