import { migrate } from '../../health/store';
import { nodeDb } from '../../health/__tests__/node-db';
import { alertDecision, DEFAULT_ALERT_PREFS, hhmm, inQuietHours, loadAlertPrefs, saveAlertPrefs } from '../alert-filter';

const at = (h: number, m = 0) => new Date(2026, 11, 27, h, m);
const night = { on: true, startMin: 23 * 60, endMin: 7 * 60 };

describe('quiet hours', () => {
  it('works across midnight', () => {
    expect(inQuietHours(night, at(23, 0))).toBe(true);
    expect(inQuietHours(night, at(2, 30))).toBe(true);
    expect(inQuietHours(night, at(6, 59))).toBe(true);
    expect(inQuietHours(night, at(7, 0))).toBe(false);
    expect(inQuietHours(night, at(22, 59))).toBe(false);
  });

  it('works within one day, and is off when switched off or start = end', () => {
    const lunch = { on: true, startMin: 12 * 60, endMin: 13 * 60 };
    expect(inQuietHours(lunch, at(12, 30))).toBe(true);
    expect(inQuietHours(lunch, at(13, 0))).toBe(false);
    expect(inQuietHours({ ...night, on: false }, at(2))).toBe(false);
    expect(inQuietHours({ on: true, startMin: 600, endMin: 600 }, at(10))).toBe(false);
  });
});

describe('which alerts reach the band (D-081, D-092)', () => {
  it('sends everything by default', () => {
    for (const s of ['messages', 'mail', 'other', 'phone'] as const) expect(alertDecision(s, DEFAULT_ALERT_PREFS, at(2)).send).toBe(true);
  });

  it('drops a source that is switched off', () => {
    const p = { ...DEFAULT_ALERT_PREFS, mail: false };
    expect(alertDecision('mail', p, at(12))).toEqual({ send: false, reason: 'Mail alerts are off' });
    expect(alertDecision('messages', p, at(12)).send).toBe(true);
  });

  it('silences messages, mail and other during quiet hours, but calls still ring', () => {
    const p = { ...DEFAULT_ALERT_PREFS, quiet: night };
    expect(alertDecision('messages', p, at(1))).toEqual({ send: false, reason: 'quiet hours' });
    expect(alertDecision('other', p, at(1)).send).toBe(false);
    expect(alertDecision('phone', p, at(1)).send).toBe(true);
    expect(alertDecision('messages', p, at(9)).send).toBe(true);
  });

  it('a Shortcut sent as Phone follows the Call alerts switch (review finding)', () => {
    expect(alertDecision('phone', DEFAULT_ALERT_PREFS, at(12), false)).toEqual({ send: false, reason: 'Call alerts are off' });
    expect(alertDecision('phone', DEFAULT_ALERT_PREFS, at(12), true).send).toBe(true);
  });
});

describe('stored preferences', () => {
  it('defaults to everything on and quiet hours off with 23:00–07:00 ready', async () => {
    const db = nodeDb();
    await migrate(db);
    expect(await loadAlertPrefs(db)).toEqual(DEFAULT_ALERT_PREFS);
    expect(hhmm(DEFAULT_ALERT_PREFS.quiet.startMin)).toBe('23:00');
    expect(hhmm(DEFAULT_ALERT_PREFS.quiet.endMin)).toBe('07:00');
  });

  it('saves and loads every switch and time', async () => {
    const db = nodeDb();
    await migrate(db);
    const p = { messages: false, mail: true, other: false, quiet: { on: true, startMin: 22 * 60 + 30, endMin: 6 * 60 } };
    await saveAlertPrefs(db, p);
    expect(await loadAlertPrefs(db)).toEqual(p);
  });
});
