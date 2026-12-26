/**
 * Health data on the phone (expo-sqlite, D-036). Records are keyed so the band's resends replace
 * rows instead of adding them. Works with any database that has expo-sqlite's async API
 * (tests use Node's built-in SQLite through the same interface).
 */
import type { StepInterval } from '../band/protocol/health';
import {
  awakenings,
  mergeSleep,
  type SleepEpisode,
  type SleepStageRecord,
  sleepMinutesForDay,
} from '../band/protocol/sleep';
import type { VitalSample } from '../band/protocol/vitals';

type Param = string | number | null;

/** The part of expo-sqlite's SQLiteDatabase we use. */
export interface HealthDb {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: Param[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getAllAsync<T>(sql: string, ...params: Param[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: Param[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export type HealthRecords = {
  steps: StepInterval[];
  vitals: VitalSample[];
  sleepEpisodes: SleepEpisode[];
  sleepStages: SleepStageRecord[];
};

export const DB_NAME = 'health.db';
const VERSION = 5;

/** Create or upgrade the tables (pass as SQLiteProvider's onInit). */
export async function migrate(db: HealthDb): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version >= VERSION) return;
  if (version < 1) await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS steps (
      start_ms INTEGER PRIMARY KEY, steps INTEGER NOT NULL, walk INTEGER NOT NULL, run INTEGER NOT NULL,
      meters REAL NOT NULL, kcal REAL NOT NULL, duration_ms INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS vitals (
      type INTEGER NOT NULL, start_ms INTEGER NOT NULL, measured_ms INTEGER NOT NULL, end_ms INTEGER,
      value INTEGER, min INTEGER, max INTEGER, uuid TEXT, PRIMARY KEY (type, start_ms));
    CREATE INDEX IF NOT EXISTS vitals_measured ON vitals (type, measured_ms);
    CREATE TABLE IF NOT EXISTS sleep_episodes (
      id TEXT PRIMARY KEY, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, score INTEGER);
    CREATE TABLE IF NOT EXISTS sleep_stages (
      sleep_id TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, kind INTEGER NOT NULL,
      PRIMARY KEY (sleep_id, start_ms, end_ms));
  `);
  // v2: small key/value settings (remembered band, personal info, goals).
  // v3: on-phone crash log (D-049).
  // v4: background activity per hour (Cycle 4).
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS app_errors (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at_ms INTEGER NOT NULL, place TEXT NOT NULL,
      message TEXT NOT NULL, stack TEXT);
    CREATE TABLE IF NOT EXISTS bg_activity (
      hour_ms INTEGER PRIMARY KEY, messages INTEGER NOT NULL, wakes INTEGER NOT NULL, connected_ms INTEGER NOT NULL);
  `);
  // v5: "uploaded to the server" marker per record (Cycle 6). Each column is added only if it's
  // missing, so a launch interrupted half-way through can't lock the app out (BUG-008).
  if (version < 5) {
    for (const table of ['steps', 'vitals', 'sleep_episodes', 'sleep_stages']) {
      const has = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM pragma_table_info('${table}') WHERE name = 'uploaded'`);
      if (!has?.n) await db.execAsync(`ALTER TABLE ${table} ADD COLUMN uploaded INTEGER NOT NULL DEFAULT 0;`);
    }
  }
  await db.execAsync(`PRAGMA user_version = ${VERSION};`);
}

export type AppError = { atMs: number; where: string; message: string; stack: string | null };
const MAX_ERRORS = 200;

/** Save an error to the on-phone crash log; keeps only the newest 200. */
export async function recordError(db: HealthDb, e: AppError): Promise<void> {
  await db.runAsync(
    'INSERT INTO app_errors (at_ms, place, message, stack) VALUES (?, ?, ?, ?)',
    e.atMs, e.where.slice(0, 100), e.message.slice(0, 1000), e.stack?.slice(0, 4000) ?? null,
  );
  await db.runAsync(
    'DELETE FROM app_errors WHERE id NOT IN (SELECT id FROM app_errors ORDER BY id DESC LIMIT ?)',
    MAX_ERRORS,
  );
}

/** Newest first. */
export async function listErrors(db: HealthDb, limit: number): Promise<AppError[]> {
  const rows = await db.getAllAsync<{ at_ms: number; place: string; message: string; stack: string | null }>(
    'SELECT at_ms, place, message, stack FROM app_errors ORDER BY id DESC LIMIT ?',
    limit,
  );
  return rows.map((r) => ({ atMs: r.at_ms, where: r.place, message: r.message, stack: r.stack }));
}

export async function clearErrors(db: HealthDb): Promise<void> {
  await db.runAsync('DELETE FROM app_errors');
}

export async function getSetting(db: HealthDb, key: string): Promise<string | null> {
  return (await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key))?.value ?? null;
}

/** Store a setting; null removes it. */
export async function setSetting(db: HealthDb, key: string, value: string | null): Promise<void> {
  if (value === null) await db.runAsync('DELETE FROM settings WHERE key = ?', key);
  else await db.runAsync('INSERT OR REPLACE INTO settings VALUES (?, ?)', key, value);
}

/**
 * Save one batch in a single transaction. Resolve before acking the band. A saved row is marked
 * "not uploaded" (so changes go to the server again); rows downloaded from the server pass
 * `uploaded: true` so the iPad never sends them back (Cycle 6).
 */
export async function saveRecords(db: HealthDb, r: HealthRecords, nowMs: number, { uploaded = false } = {}): Promise<void> {
  const up = uploaded ? 1 : 0;
  const sleep = mergeSleep({ episodes: [], stages: [] }, { episodes: r.sleepEpisodes, stages: r.sleepStages }, nowMs);
  await db.withTransactionAsync(async () => {
    for (const s of r.steps) {
      await db.runAsync(
        'INSERT OR REPLACE INTO steps (start_ms, steps, walk, run, meters, kcal, duration_ms, uploaded) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        s.startMs, s.steps, s.walk, s.run, s.meters, s.kcal, s.durationMs, up,
      );
    }
    for (const v of r.vitals) {
      const at = v.endMs ?? v.startMs;
      if (v.startMs === null || at === null || v.type === 16) continue;
      await db.runAsync(
        'INSERT OR REPLACE INTO vitals (type, start_ms, measured_ms, end_ms, value, min, max, uuid, uploaded) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        v.type, v.startMs, at, v.endMs, v.value, v.min, v.max, v.uuid, up,
      );
    }
    for (const e of sleep.episodes) {
      await db.runAsync('INSERT OR REPLACE INTO sleep_episodes (id, start_ms, end_ms, score, uploaded) VALUES (?, ?, ?, ?, ?)', e.id, e.startMs, e.endMs, e.score, up);
    }
    for (const s of sleep.stages) {
      await db.runAsync('INSERT OR REPLACE INTO sleep_stages (sleep_id, start_ms, end_ms, kind, uploaded) VALUES (?, ?, ?, ?, ?)', s.sleepId, s.startMs, s.endMs, s.kind, up);
    }
  });
}

export type Reading = { value: number; atMs: number };
export type TodaySummary = {
  steps: number;
  meters: number;
  kcal: number;
  /** Minutes in which the band counted steps (the "Active min" ring). */
  activeMinutes: number;
  heartRate: (Reading & { min: number; max: number }) | null;
  stress: Reading | null;
  spo2: Reading | null;
  sleep: { minutes: number; score: number | null; awakenings: number } | null;
  /** Newest record of any kind, any day: "last synced data". */
  lastRecordMs: number | null;
};

/** Everything the Today screen shows, for the day [dayStartMs, dayEndMs). */
export async function todaySummary(db: HealthDb, dayStartMs: number, dayEndMs: number): Promise<TodaySummary> {
  const act = await db.getFirstAsync<{ steps: number | null; meters: number | null; kcal: number | null; active: number | null }>(
    `SELECT SUM(steps) AS steps, SUM(meters) AS meters, SUM(kcal) AS kcal,
       SUM(CASE WHEN steps > 0 THEN 1 ELSE 0 END) AS active
     FROM steps WHERE start_ms >= ? AND start_ms < ?`,
    dayStartMs, dayEndMs,
  );
  const latest = (type: number) =>
    db.getFirstAsync<{ value: number; measured_ms: number }>(
      'SELECT value, measured_ms FROM vitals WHERE type = ? AND value IS NOT NULL AND measured_ms >= ? AND measured_ms < ? ORDER BY measured_ms DESC LIMIT 1',
      type, dayStartMs, dayEndMs,
    );
  const reading = (r: { value: number; measured_ms: number } | null): Reading | null =>
    r ? { value: r.value, atMs: r.measured_ms } : null;
  const hr = await latest(10);
  const hrRange = await db.getFirstAsync<{ lo: number; hi: number }>(
    'SELECT MIN(value) AS lo, MAX(value) AS hi FROM vitals WHERE type = 10 AND value IS NOT NULL AND measured_ms >= ? AND measured_ms < ?',
    dayStartMs, dayEndMs,
  );

  const episodes = (
    await db.getAllAsync<{ id: string; start_ms: number; end_ms: number; score: number | null }>(
      'SELECT * FROM sleep_episodes WHERE end_ms >= ? AND end_ms < ? ORDER BY end_ms',
      dayStartMs, dayEndMs,
    )
  ).map((e): SleepEpisode => ({ id: e.id, startMs: e.start_ms, endMs: e.end_ms, score: e.score }));
  const stages = episodes.length
    ? (
        await db.getAllAsync<{ sleep_id: string; start_ms: number; end_ms: number; kind: number }>(
          `SELECT * FROM sleep_stages WHERE sleep_id IN (${episodes.map(() => '?').join(',')})`,
          ...episodes.map((e) => e.id),
        )
      ).map((s): SleepStageRecord => ({ sleepId: s.sleep_id, startMs: s.start_ms, endMs: s.end_ms, kind: s.kind }))
    : [];
  const minutes = sleepMinutesForDay(episodes, stages, dayStartMs, dayEndMs);

  const last = await db.getFirstAsync<{ t: number | null }>(
    `SELECT MAX(t) AS t FROM (
       SELECT MAX(start_ms) AS t FROM steps UNION ALL SELECT MAX(measured_ms) FROM vitals
       UNION ALL SELECT MAX(end_ms) FROM sleep_episodes)`,
  );

  return {
    steps: act?.steps ?? 0,
    meters: act?.meters ?? 0,
    kcal: act?.kcal ?? 0,
    activeMinutes: act?.active ?? 0,
    heartRate: hr && hrRange ? { ...reading(hr)!, min: hrRange.lo, max: hrRange.hi } : null,
    stress: reading(await latest(19)),
    spo2: reading(await latest(112)),
    sleep:
      minutes === null
        ? null
        : {
            minutes,
            score: episodes[episodes.length - 1].score,
            awakenings: episodes.reduce((n, e) => n + awakenings(e, stages), 0),
          },
    lastRecordMs: last?.t ?? null,
  };
}

export type Activity = { messages: number; wakes: number; connectedMs: number };

/** Add background activity to the hour that starts at `hourMs`. */
export async function addActivity(db: HealthDb, hourMs: number, a: Activity): Promise<void> {
  await db.runAsync(
    `INSERT INTO bg_activity VALUES (?, ?, ?, ?)
     ON CONFLICT(hour_ms) DO UPDATE SET messages = messages + excluded.messages,
       wakes = wakes + excluded.wakes, connected_ms = connected_ms + excluded.connected_ms`,
    hourMs, a.messages, a.wakes, a.connectedMs,
  );
}

/** Totals since `fromMs`, plus how many hours had any activity. */
export async function activitySince(db: HealthDb, fromMs: number): Promise<Activity & { hours: number }> {
  const r = await db.getFirstAsync<{ m: number | null; w: number | null; c: number | null; h: number }>(
    'SELECT SUM(messages) AS m, SUM(wakes) AS w, SUM(connected_ms) AS c, COUNT(*) AS h FROM bg_activity WHERE hour_ms >= ?',
    fromMs,
  );
  return { messages: r?.m ?? 0, wakes: r?.w ?? 0, connectedMs: r?.c ?? 0, hours: r?.h ?? 0 };
}
