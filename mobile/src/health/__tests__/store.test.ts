import { SleepStage } from '../../band/protocol/sleep';
import { activitySince, addActivity, clearErrors, getSetting, listErrors, migrate, recordError, saveRecords, setSetting, todaySummary, type HealthRecords } from '../store';
import { nodeDb } from './node-db';

const day = Date.UTC(2026, 11, 26);
const H = 3_600_000;
const empty: HealthRecords = { steps: [], vitals: [], sleepEpisodes: [], sleepStages: [] };
const step = (startMs: number, steps: number) => ({ startMs, steps, walk: steps, run: 0, meters: steps * 0.7, kcal: steps * 0.04, durationMs: 60_000 });
const vital = (type: number, startMs: number, value: number) => ({ type, startMs, endMs: null, value, min: null, max: null, score: null, uuid: null });

async function freshDb() {
  const db = nodeDb();
  await migrate(db);
  return db;
}

describe('health store (expo-sqlite)', () => {
  it('creates the tables once (migration is idempotent)', async () => {
    const db = await freshDb();
    await migrate(db);
    expect(await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({ user_version: 5 });
  });

  it('sums today\'s steps, distance and calories; a resent minute replaces, never doubles', async () => {
    const db = await freshDb();
    await saveRecords(db, { ...empty, steps: [step(day + 9 * H, 46), step(day + 9 * H + 60_000, 64), step(day - H, 500)] }, day + 12 * H);
    await saveRecords(db, { ...empty, steps: [step(day + 9 * H, 46)] }, day + 12 * H);
    const t = await todaySummary(db, day, day + 24 * H);
    expect(t.steps).toBe(110);
    expect(t.meters).toBeCloseTo(77);
    expect(t.kcal).toBeCloseTo(4.4);
  });

  it('latest heart rate, stress and SpO2 of the day, plus the day\'s heart-rate range', async () => {
    const db = await freshDb();
    await saveRecords(db, { ...empty, vitals: [
      vital(10, day + 8 * H, 61), vital(10, day + 10 * H, 88), vital(10, day + 11 * H, 72),
      vital(19, day + 9 * H, 30), vital(112, day + 7 * H, 97), vital(10, day - H, 50),
    ] }, day + 12 * H);
    const t = await todaySummary(db, day, day + 24 * H);
    expect(t.heartRate).toEqual({ value: 72, atMs: day + 11 * H, min: 61, max: 88 });
    expect(t.stress).toEqual({ value: 30, atMs: day + 9 * H });
    expect(t.spo2).toEqual({ value: 97, atMs: day + 7 * H });
  });

  it('sleep that ended today, awake time subtracted with complete stages; resends counted once', async () => {
    const db = await freshDb();
    const night = { id: 'n', startMs: day - H, endMs: day + 7 * H, score: 80 };
    const stages = [
      { sleepId: 'n', startMs: night.startMs, endMs: night.startMs + H, kind: SleepStage.awake },
      { sleepId: 'n', startMs: night.startMs + H, endMs: night.endMs, kind: SleepStage.deep },
    ];
    await saveRecords(db, { ...empty, sleepEpisodes: [night], sleepStages: stages }, day + 12 * H);
    await saveRecords(db, { ...empty, sleepEpisodes: [night], sleepStages: stages }, day + 12 * H);
    const t = await todaySummary(db, day, day + 24 * H);
    expect(t.sleep).toEqual({ minutes: 7 * 60, score: 80, awakenings: 1 });
  });

  it('empty day: zeros for activity, null for the rest', async () => {
    const t = await todaySummary(await freshDb(), day, day + 24 * H);
    expect(t).toEqual({ steps: 0, meters: 0, kcal: 0, activeMinutes: 0, heartRate: null, stress: null, spo2: null, sleep: null, lastRecordMs: null });
  });

  it('drops impossible sleep (ends in the future)', async () => {
    const db = await freshDb();
    await saveRecords(db, { ...empty, sleepEpisodes: [{ id: 'x', startMs: day, endMs: day + 30 * H, score: null }] }, day + 12 * H);
    expect((await todaySummary(db, day, day + 48 * H)).sleep).toBeNull();
  });
});

describe('health store: active minutes and settings', () => {
  it('active minutes = minutes in which the band counted steps', async () => {
    const db = await freshDb();
    await saveRecords(db, { ...empty, steps: [step(day + 9 * H, 46), step(day + 9 * H + 60_000, 0), step(day + 9 * H + 120_000, 12)] }, day + 12 * H);
    expect((await todaySummary(db, day, day + 24 * H)).activeMinutes).toBe(2);
  });

  it('stores and reads settings; null when missing', async () => {
    const db = await freshDb();
    expect(await getSetting(db, 'band.id')).toBeNull();
    await setSetting(db, 'band.id', 'ABC');
    await setSetting(db, 'band.id', 'DEF');
    expect(await getSetting(db, 'band.id')).toBe('DEF');
    await setSetting(db, 'band.id', null);
    expect(await getSetting(db, 'band.id')).toBeNull();
  });

  it('upgrades a version-1 database without losing data', async () => {
    const db = nodeDb();
    // A real version-1 database (all four v1 tables).
    await db.execAsync(`CREATE TABLE steps (start_ms INTEGER PRIMARY KEY, steps INTEGER NOT NULL, walk INTEGER NOT NULL, run INTEGER NOT NULL,
      meters REAL NOT NULL, kcal REAL NOT NULL, duration_ms INTEGER NOT NULL);
      CREATE TABLE vitals (type INTEGER NOT NULL, start_ms INTEGER NOT NULL, measured_ms INTEGER NOT NULL, end_ms INTEGER,
      value INTEGER, min INTEGER, max INTEGER, uuid TEXT, PRIMARY KEY (type, start_ms));
      CREATE TABLE sleep_episodes (id TEXT PRIMARY KEY, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, score INTEGER);
      CREATE TABLE sleep_stages (sleep_id TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, kind INTEGER NOT NULL,
      PRIMARY KEY (sleep_id, start_ms, end_ms));
      PRAGMA user_version = 1;`);
    await db.runAsync('INSERT INTO steps VALUES (?, ?, ?, ?, ?, ?, ?)', day + H, 50, 50, 0, 35, 2, 60_000);
    await migrate(db);
    expect(await db.getFirstAsync<{ n: number }>('SELECT steps AS n FROM steps')).toEqual({ n: 50 });
    await setSetting(db, 'k', 'v');
    expect(await getSetting(db, 'k')).toBe('v');
  });
});

describe('crash log', () => {
  it('records errors newest first, keeps the latest 200, and clears', async () => {
    const db = await freshDb();
    for (let i = 0; i < 205; i++) await recordError(db, { atMs: i, where: 'test', message: `boom ${i}`, stack: null });
    const list = await listErrors(db, 500);
    expect(list).toHaveLength(200);
    expect(list[0]).toEqual({ atMs: 204, where: 'test', message: 'boom 204', stack: null });
    expect(list[199].message).toBe('boom 5');
    await clearErrors(db);
    expect(await listErrors(db, 10)).toEqual([]);
  });

  it('cuts very long messages and stacks', async () => {
    const db = await freshDb();
    await recordError(db, { atMs: 1, where: 'w', message: 'x'.repeat(5000), stack: 'y'.repeat(20_000) });
    const [e] = await listErrors(db, 1);
    expect(e.message.length).toBe(1000);
    expect(e.stack?.length).toBe(4000);
  });
});

describe('background activity counter (Cycle 4)', () => {
  it('adds counts per hour and sums them since a time', async () => {
    const db = await freshDb();
    await addActivity(db, day + 9 * H, { messages: 10, wakes: 2, connectedMs: 600_000 });
    await addActivity(db, day + 9 * H, { messages: 5, wakes: 1, connectedMs: 300_000 });
    await addActivity(db, day + 10 * H, { messages: 7, wakes: 0, connectedMs: 3_600_000 });
    await addActivity(db, day - 30 * H, { messages: 99, wakes: 9, connectedMs: 1 });
    expect(await activitySince(db, day)).toEqual({ messages: 22, wakes: 3, connectedMs: 4_500_000, hours: 2 });
  });

  it('nothing recorded', async () => {
    expect(await activitySince(await freshDb(), day)).toEqual({ messages: 0, wakes: 0, connectedMs: 0, hours: 0 });
  });
});

describe('migration v5 is crash-safe (BUG-008)', () => {
  it('finishes when an earlier launch added only some of the new columns', async () => {
    const db = nodeDb();
    await migrate(db);
    // Pretend a launch was killed after adding the column to `steps` only.
    await db.execAsync(`PRAGMA user_version = 4;`);
    await migrate(db);
    expect(await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version')).toEqual({ user_version: 5 });
  });
});
