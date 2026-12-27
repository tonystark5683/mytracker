/**
 * Which alerts may reach the band (Cycle 7, D-081, D-092 to D-094).
 * iOS only lets MyTracker hear calls and Shortcuts requests, so the switches are per source,
 * not per app. Quiet hours silence Messages, Mail and Other; calls still ring (D-092).
 * Pure functions + settings-table storage; no React.
 */
import { getSetting, type HealthDb, setSetting } from '../health/store';

export type AlertSource = 'messages' | 'mail' | 'phone' | 'other';

export type AlertPrefs = {
  messages: boolean;
  mail: boolean;
  other: boolean;
  quiet: { on: boolean; startMin: number; endMin: number };
};

/** Everything on; quiet hours off with 23:00–07:00 ready (D-093). */
export const DEFAULT_ALERT_PREFS: AlertPrefs = {
  messages: true,
  mail: true,
  other: true,
  quiet: { on: false, startMin: 23 * 60, endMin: 7 * 60 },
};

/** Minutes since local midnight. */
const minuteOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** True inside [start, end), also across midnight (23:00–07:00). Start = end means no quiet time. */
export function inQuietHours(q: AlertPrefs['quiet'], now: Date): boolean {
  if (!q.on || q.startMin === q.endMin) return false;
  const m = minuteOfDay(now);
  return q.startMin < q.endMin ? m >= q.startMin && m < q.endMin : m >= q.startMin || m < q.endMin;
}

export type AlertDecision = { send: true } | { send: false; reason: string };

/**
 * 'phone' (a Shortcut sending as Phone) follows the "Call alerts" switch and, like real calls, isn't
 * silenced by quiet hours (D-092). Real calls (CallKit) don't come through here.
 */
export function alertDecision(source: AlertSource, prefs: AlertPrefs, now: Date, callAlertsOn = true): AlertDecision {
  if (source === 'phone') return callAlertsOn ? { send: true } : { send: false, reason: 'Call alerts are off' };
  if (!prefs[source]) return { send: false, reason: `${source === 'other' ? 'Other' : source === 'mail' ? 'Mail' : 'Messages'} alerts are off` };
  if (inQuietHours(prefs.quiet, now)) return { send: false, reason: 'quiet hours' };
  return { send: true };
}

const KEYS = {
  messages: 'alerts.messages',
  mail: 'alerts.mail',
  other: 'alerts.other',
  quietOn: 'alerts.quiet',
  quietStart: 'alerts.quietStart',
  quietEnd: 'alerts.quietEnd',
} as const;

const validMinute = (v: string | null, fallback: number) => {
  const n = v === null ? NaN : Number(v);
  return Number.isInteger(n) && n >= 0 && n < 24 * 60 ? n : fallback;
};

export async function loadAlertPrefs(db: HealthDb): Promise<AlertPrefs> {
  const [messages, mail, other, quietOn, start, end] = await Promise.all(
    [KEYS.messages, KEYS.mail, KEYS.other, KEYS.quietOn, KEYS.quietStart, KEYS.quietEnd].map((k) => getSetting(db, k)),
  );
  const d = DEFAULT_ALERT_PREFS;
  return {
    messages: messages === null ? d.messages : messages !== '0',
    mail: mail === null ? d.mail : mail !== '0',
    other: other === null ? d.other : other !== '0',
    quiet: {
      on: quietOn === null ? d.quiet.on : quietOn === '1',
      startMin: validMinute(start, d.quiet.startMin),
      endMin: validMinute(end, d.quiet.endMin),
    },
  };
}

export async function saveAlertPrefs(db: HealthDb, p: AlertPrefs): Promise<void> {
  await Promise.all([
    setSetting(db, KEYS.messages, p.messages ? '1' : '0'),
    setSetting(db, KEYS.mail, p.mail ? '1' : '0'),
    setSetting(db, KEYS.other, p.other ? '1' : '0'),
    setSetting(db, KEYS.quietOn, p.quiet.on ? '1' : '0'),
    setSetting(db, KEYS.quietStart, String(p.quiet.startMin)),
    setSetting(db, KEYS.quietEnd, String(p.quiet.endMin)),
  ]);
}

/** "23:00" for 1380. */
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
