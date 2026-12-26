import { BackgroundCounter, shouldBackgroundSync } from '../bg-counter';

const H = 3_600_000;
const t0 = Date.UTC(2026, 11, 27, 18, 0, 0);

describe('BackgroundCounter', () => {
  it('counts nothing in the foreground (or while only "inactive")', () => {
    const c = new BackgroundCounter();
    c.message(t0);
    expect(c.take()).toEqual([]);
  });

  it('counts messages, and a wake-up after 30 s of silence', () => {
    const c = new BackgroundCounter();
    c.enterBackground(t0, false);
    c.message(t0 + 1_000);
    c.message(t0 + 5_000);
    c.message(t0 + 60_000);
    expect(c.take()).toEqual([{ hourMs: t0, messages: 3, wakes: 1, connectedMs: 0 }]);
  });

  it('splits connected time at hour boundaries (never more than an hour per hour)', () => {
    const c = new BackgroundCounter();
    c.enterBackground(t0 + 30 * 60_000, true); // 18:30
    c.enterForeground(t0 + 2 * H + 15 * 60_000); // 20:15
    expect(c.take()).toEqual([
      { hourMs: t0, messages: 0, wakes: 0, connectedMs: 30 * 60_000 },
      { hourMs: t0 + H, messages: 0, wakes: 0, connectedMs: H },
      { hourMs: t0 + 2 * H, messages: 0, wakes: 0, connectedMs: 15 * 60_000 },
    ]);
  });

  it('checkpoint writes connected time so far and keeps counting (survives the app being killed)', () => {
    const c = new BackgroundCounter();
    c.enterBackground(t0, true);
    c.checkpoint(t0 + 10 * 60_000);
    expect(c.take()).toEqual([{ hourMs: t0, messages: 0, wakes: 0, connectedMs: 10 * 60_000 }]);
    c.enterForeground(t0 + 15 * 60_000);
    expect(c.take()).toEqual([{ hourMs: t0, messages: 0, wakes: 0, connectedMs: 5 * 60_000 }]);
  });

  it('stops connected time when the band disconnects in the background', () => {
    const c = new BackgroundCounter();
    c.enterBackground(t0, true);
    c.connection(t0 + 20 * 60_000, false);
    c.enterForeground(t0 + 50 * 60_000);
    expect(c.take()).toEqual([{ hourMs: t0, messages: 0, wakes: 0, connectedMs: 20 * 60_000 }]);
  });

  it('asks for a flush every 20 messages or when the hour changes', () => {
    const c = new BackgroundCounter();
    c.enterBackground(t0, false);
    for (let i = 0; i < 19; i++) c.message(t0 + i * 1000);
    expect(c.shouldFlush(t0 + 20_000)).toBe(false);
    c.message(t0 + 20_000);
    expect(c.shouldFlush(t0 + 20_000)).toBe(true);
    c.take();
    c.message(t0 + H + 1);
    expect(c.shouldFlush(t0 + H + 1)).toBe(true);
  });
});

describe('background sync rule (D-065)', () => {
  it('syncs only in the background, when connected and ready, and 30+ min after the last sync', () => {
    const base = { inBackground: true, ready: true, lastSyncMs: t0 };
    expect(shouldBackgroundSync({ ...base, nowMs: t0 + 29 * 60_000 })).toBe(false);
    expect(shouldBackgroundSync({ ...base, nowMs: t0 + 30 * 60_000 })).toBe(true);
    expect(shouldBackgroundSync({ ...base, inBackground: false, nowMs: t0 + H })).toBe(false);
    expect(shouldBackgroundSync({ ...base, ready: false, nowMs: t0 + H })).toBe(false);
    expect(shouldBackgroundSync({ ...base, lastSyncMs: 0, nowMs: t0 })).toBe(true);
  });
});
