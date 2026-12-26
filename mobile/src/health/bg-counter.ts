/**
 * Background activity counter (Cycle 4), pure so it can be unit-tested.
 * Counts band messages and wake-ups while the app is in the background, and the time it stays
 * connected there, split per clock hour. `take()` hands back what to add to the database.
 * Only iOS's 'background' state counts; the short 'inactive' state (Control Center, app switcher)
 * doesn't, so callers call enterBackground only for 'background'.
 */
import type { Activity } from './store';

const HOUR = 3_600_000;
const WAKE_GAP_MS = 30_000;
const FLUSH_EVERY = 20;

export type ActivityRow = Activity & { hourMs: number };

const hourOf = (ms: number) => ms - (ms % HOUR);

export class BackgroundCounter {
  private inBackground = false;
  private lastAt = 0;
  private connectedSince = 0;
  private pending = new Map<number, Activity>();
  private pendingMessages = 0;
  private lastFlushHour = 0;

  get active(): boolean {
    return this.inBackground;
  }

  enterBackground(nowMs: number, connected: boolean): void {
    this.inBackground = true;
    this.lastAt = nowMs;
    this.lastFlushHour = hourOf(nowMs);
    this.connectedSince = connected ? nowMs : 0;
  }

  enterForeground(nowMs: number): void {
    if (!this.inBackground) return;
    this.accrue(nowMs);
    this.connectedSince = 0;
    this.inBackground = false;
  }

  /** The band connected or disconnected while in the background. */
  connection(nowMs: number, connected: boolean): void {
    if (!this.inBackground) return;
    if (connected && !this.connectedSince) this.connectedSince = nowMs;
    if (!connected) {
      this.accrue(nowMs);
      this.connectedSince = 0;
    }
  }

  message(nowMs: number): void {
    if (!this.inBackground) return;
    this.add(hourOf(nowMs), { messages: 1, wakes: nowMs - this.lastAt > WAKE_GAP_MS ? 1 : 0, connectedMs: 0 });
    this.lastAt = nowMs;
    this.pendingMessages += 1;
  }

  /** Move the connected time so far into the pending rows (call before a flush). */
  checkpoint(nowMs: number): void {
    if (!this.connectedSince) return;
    this.accrue(nowMs);
    this.connectedSince = nowMs;
  }

  /** Time to write to the database? Every 20 messages, or once the clock hour has changed. */
  shouldFlush(nowMs: number): boolean {
    return this.pendingMessages >= FLUSH_EVERY || (this.inBackground && hourOf(nowMs) !== this.lastFlushHour);
  }

  /** Rows to add to the database, oldest hour first; clears them. */
  take(): ActivityRow[] {
    const rows = [...this.pending.entries()].sort((a, b) => a[0] - b[0]).map(([hourMs, a]) => ({ hourMs, ...a }));
    this.pending.clear();
    this.pendingMessages = 0;
    if (rows.length) this.lastFlushHour = Math.max(this.lastFlushHour, rows[rows.length - 1].hourMs);
    return rows;
  }

  private accrue(untilMs: number): void {
    let from = this.connectedSince;
    if (!from || untilMs <= from) return;
    while (from < untilMs) {
      const end = Math.min(hourOf(from) + HOUR, untilMs);
      this.add(hourOf(from), { messages: 0, wakes: 0, connectedMs: end - from });
      from = end;
    }
  }

  private add(hourMs: number, a: Activity): void {
    const p = this.pending.get(hourMs) ?? { messages: 0, wakes: 0, connectedMs: 0 };
    this.pending.set(hourMs, { messages: p.messages + a.messages, wakes: p.wakes + a.wakes, connectedMs: p.connectedMs + a.connectedMs });
  }
}

/** Background sync (D-065): ask the band for new data at most every 30 minutes while connected in the background. */
export const BACKGROUND_SYNC_MS = 30 * 60_000;
export function shouldBackgroundSync(s: { nowMs: number; lastSyncMs: number; inBackground: boolean; ready: boolean }): boolean {
  return s.inBackground && s.ready && s.nowMs - s.lastSyncMs >= BACKGROUND_SYNC_MS;
}
