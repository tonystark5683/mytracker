/**
 * Queries for the Heart, Sleep and Steps detail screens (Cycle 3). Day boundaries come from the
 * caller in local time, so these stay time-zone free and testable.
 */
import { awakenings, completeStages, SleepStage, type SleepEpisode, type SleepStageRecord, sleepMillis, sleepMinutesForDay, stagesFor, unionMillis } from '../band/protocol/sleep';
import type { HealthDb } from './store';
import { type Zone, zoneOf } from './zones';

const MAX_GAP_MS = 10 * 60_000;

export type HeartReading = { atMs: number; bpm: number };
export type HeartDay = {
  readings: HeartReading[];
  min: number | null;
  max: number | null;
  latest: HeartReading | null;
  /** Minutes per zone: each reading counts until the next one, gaps over 10 min don't count. */
  zoneMinutes: Record<Zone, number>;
};

export async function heartDay(db: HealthDb, startMs: number, endMs: number, maxHr: number): Promise<HeartDay> {
  const rows = await db.getAllAsync<{ measured_ms: number; value: number }>(
    'SELECT measured_ms, value FROM vitals WHERE type = 10 AND value IS NOT NULL AND measured_ms >= ? AND measured_ms < ? ORDER BY measured_ms',
    startMs, endMs,
  );
  const readings = rows.map((r) => ({ atMs: r.measured_ms, bpm: r.value }));
  const zoneMinutes: Record<Zone, number> = { rest: 0, light: 0, hard: 0 };
  for (let i = 0; i + 1 < readings.length; i++) {
    const gap = readings[i + 1].atMs - readings[i].atMs;
    if (gap > 0 && gap <= MAX_GAP_MS) zoneMinutes[zoneOf(readings[i].bpm, maxHr)] += Math.round(gap / 60_000);
  }
  const bpms = readings.map((r) => r.bpm);
  return {
    readings,
    min: bpms.length ? Math.min(...bpms) : null,
    max: bpms.length ? Math.max(...bpms) : null,
    latest: readings.at(-1) ?? null,
    zoneMinutes,
  };
}

/** Lowest and highest heart rate for each day between consecutive boundaries. */
export async function rangesByDay(db: HealthDb, boundaries: number[]): Promise<{ min: number | null; max: number | null }[]> {
  const out = [];
  for (let i = 0; i + 1 < boundaries.length; i++) {
    const r = await db.getFirstAsync<{ lo: number | null; hi: number | null }>(
      'SELECT MIN(value) AS lo, MAX(value) AS hi FROM vitals WHERE type = 10 AND value IS NOT NULL AND measured_ms >= ? AND measured_ms < ?',
      boundaries[i], boundaries[i + 1],
    );
    out.push({ min: r?.lo ?? null, max: r?.hi ?? null });
  }
  return out;
}

/** Steps and metres for each day between consecutive boundaries. */
export async function stepsByDay(db: HealthDb, boundaries: number[]): Promise<{ steps: number; meters: number }[]> {
  const out = [];
  for (let i = 0; i + 1 < boundaries.length; i++) {
    const r = await db.getFirstAsync<{ steps: number | null; meters: number | null }>(
      'SELECT SUM(steps) AS steps, SUM(meters) AS meters FROM steps WHERE start_ms >= ? AND start_ms < ?',
      boundaries[i], boundaries[i + 1],
    );
    out.push({ steps: r?.steps ?? 0, meters: r?.meters ?? 0 });
  }
  return out;
}

export type StageName = 'awake' | 'rem' | 'light' | 'deep';
const STAGE_NAME: Record<number, StageName> = {
  [SleepStage.awake]: 'awake',
  [SleepStage.rem]: 'rem',
  [SleepStage.light]: 'light',
  [SleepStage.deep]: 'deep',
};

export type SleepNight = {
  bedMs: number;
  wakeMs: number;
  score: number | null;
  asleepMinutes: number;
  awakenings: number;
  /** False when the band's stages don't cover the night: show the total only. */
  stagesComplete: boolean;
  stages: { startMs: number; endMs: number; stage: StageName }[];
  minutesByStage: Record<StageName, number>;
};

type EpisodeRow = { id: string; start_ms: number; end_ms: number; score: number | null };

async function stagesOf(db: HealthDb, ids: string[]): Promise<SleepStageRecord[]> {
  if (!ids.length) return [];
  return (
    await db.getAllAsync<{ sleep_id: string; start_ms: number; end_ms: number; kind: number }>(
      `SELECT * FROM sleep_stages WHERE sleep_id IN (${ids.map(() => '?').join(',')}) ORDER BY start_ms`,
      ...ids,
    )
  ).map((s): SleepStageRecord => ({ sleepId: s.sleep_id, startMs: s.start_ms, endMs: s.end_ms, kind: s.kind }));
}

function nightOf(e: EpisodeRow, all: SleepStageRecord[]): SleepNight {
  const episode: SleepEpisode = { id: e.id, startMs: e.start_ms, endMs: e.end_ms, score: e.score };
  const rows = all.filter((s) => s.sleepId === e.id);
  const complete = completeStages(episode, rows);
  const clipped = complete ? stagesFor(episode, rows) : [];
  const minutesByStage: Record<StageName, number> = { awake: 0, rem: 0, light: 0, deep: 0 };
  for (const kind of [SleepStage.awake, SleepStage.rem, SleepStage.light, SleepStage.deep]) {
    const name = STAGE_NAME[kind];
    minutesByStage[name] = Math.round(unionMillis(clipped.filter((s) => s.kind === kind).map((s) => [s.startMs, s.endMs])) / 60_000);
  }
  return {
    bedMs: episode.startMs,
    wakeMs: episode.endMs,
    score: episode.score,
    asleepMinutes: Math.floor(sleepMillis([episode], rows) / 60_000),
    awakenings: complete ? awakenings(episode, rows) : 0,
    stagesComplete: complete,
    stages: clipped.map((s) => ({ startMs: s.startMs, endMs: s.endMs, stage: STAGE_NAME[s.kind] })),
    minutesByStage,
  };
}

export type SleepDay = {
  /** The longest sleep that ended in the day: the night (D-100). */
  night: SleepNight;
  /** Other sleeps that ended in the day, in time order. */
  naps: { bedMs: number; wakeMs: number; asleepMinutes: number }[];
  /** All sleep that ended in the day, the same number Today shows. */
  totalMinutes: number;
};

/** The day's sleep: main sleep with stages, naps, and the total (BUG-012). Null if none. */
export async function sleepDay(db: HealthDb, startMs: number, endMs: number): Promise<SleepDay | null> {
  const episodes = await db.getAllAsync<EpisodeRow>('SELECT * FROM sleep_episodes WHERE end_ms >= ? AND end_ms < ? ORDER BY start_ms', startMs, endMs);
  if (!episodes.length) return null;
  const stages = await stagesOf(db, episodes.map((e) => e.id));
  const nights = episodes.map((e) => ({ e, n: nightOf(e, stages) }));
  const main = nights.reduce((a, b) => (b.n.wakeMs - b.n.bedMs > a.n.wakeMs - a.n.bedMs ? b : a));
  const asEpisodes = episodes.map((e): SleepEpisode => ({ id: e.id, startMs: e.start_ms, endMs: e.end_ms, score: e.score }));
  return {
    night: main.n,
    naps: nights.filter((x) => x !== main).map(({ n }) => ({ bedMs: n.bedMs, wakeMs: n.wakeMs, asleepMinutes: n.asleepMinutes })),
    totalMinutes: sleepMinutesForDay(asEpisodes, stages, startMs, endMs) ?? 0,
  };
}

/** The day's main sleep only (kept for callers that need just the night). */
export async function sleepNight(db: HealthDb, startMs: number, endMs: number): Promise<SleepNight | null> {
  return (await sleepDay(db, startMs, endMs))?.night ?? null;
}
