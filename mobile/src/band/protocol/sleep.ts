/**
 * Sleep: episodes (type 16, decoded by vitals.ts) and stages (type 17, fixed eight-field records).
 * Ported from yuriyurin/Fit3-App Fit3Sleep.kt (GPL-3.0-only). Totals: subtract awake time only
 * when the stages cover the whole episode without contradictions; otherwise use the full window.
 */
import { type Bytes, hex, readLe32 } from './bytes';
import { parseVitals } from './vitals';

const EPOCH_1990_S = 631_152_000;

export const SleepStage = { awake: 40001, light: 40002, deep: 40003, rem: 40004 } as const;

export type SleepEpisode = { id: string; startMs: number; endMs: number; score: number | null };
export type SleepStageRecord = { sleepId: string; startMs: number; endMs: number; kind: number };
export type SleepRecords = { episodes: SleepEpisode[]; stages: SleepStageRecord[] };

const STAGE_WIDTH: Record<number, number> = { 1: 4, 2: 4, 3: 4, 5: 4, 82: 4, 151: 4, 153: 4, 85: 16 };

/** SYNC_DATA type 17 → stages, or null if not one / malformed. */
export function parseSleepStages(message: Bytes): SleepStageRecord[] | null {
  if (message.length < 6 || message[0] !== 0x82 || message[2] !== 0xe0 || message[5] !== 17) return null;
  const out: SleepStageRecord[] = [];
  let o = 6;
  for (let n = 0; n < 10_000; n++) {
    if (o >= message.length) return null;
    const more = message[o++];
    if (more > 1) return null;
    const fields = new Map<number, Bytes>();
    for (let k = 0; k < 8; k++) {
      if (o >= message.length) return null;
      const id = message[o++];
      const width = STAGE_WIDTH[id];
      if (!width || fields.has(id) || o + width > message.length) return null;
      fields.set(id, message.subarray(o, o + width));
      o += width;
    }
    const time = (id: number) => ((readLe32(fields.get(id)!, 0) ?? 0) + EPOCH_1990_S) * 1000;
    if (!fields.has(1) || !fields.has(2) || !fields.has(82) || !fields.has(85)) return null;
    out.push({ sleepId: hex(fields.get(85)!), startMs: time(1), endMs: time(2), kind: readLe32(fields.get(82)!, 0) ?? 0 });
    if (more === 0) return out;
  }
  return null;
}

/** SYNC_DATA type 16 → episodes (id = UUID, or "start:end" when there is none). */
export function parseSleepEpisodes(message: Bytes): SleepEpisode[] | null {
  const samples = parseVitals(message);
  if (!samples || message[5] !== 16) return null;
  return samples.flatMap((s) =>
    s.startMs !== null && s.endMs !== null
      ? [{ id: s.uuid ?? `${s.startMs}:${s.endMs}`, startMs: s.startMs, endMs: s.endMs, score: s.score }]
      : [],
  );
}

const valid = (start: number, end: number, nowMs: number) =>
  start >= 946_684_800_000 && end > start && end - start <= 36 * 3_600_000 && end <= nowMs + 300_000;

/** Add new records to known ones: drop impossible ones, de-duplicate (resends), sort by start. */
export function mergeSleep(known: SleepRecords, incoming: SleepRecords, nowMs: number): SleepRecords {
  const episodes = new Map(known.episodes.map((e) => [e.id, e]));
  for (const e of incoming.episodes) if (valid(e.startMs, e.endMs, nowMs)) episodes.set(e.id, e);
  const key = (s: SleepStageRecord) => `${s.sleepId}|${s.startMs}|${s.endMs}`;
  const stages = new Map(known.stages.map((s) => [key(s), s]));
  for (const s of incoming.stages) if (valid(s.startMs, s.endMs, nowMs)) stages.set(key(s), s);
  return {
    episodes: [...episodes.values()].sort((a, b) => a.startMs - b.startMs),
    stages: [...stages.values()].sort((a, b) => a.startMs - b.startMs),
  };
}

/** Stages of one episode, clipped to its window. */
export function stagesFor(episode: SleepEpisode, stages: SleepStageRecord[]): SleepStageRecord[] {
  return stages
    .filter((s) => s.sleepId === episode.id && s.startMs < episode.endMs && s.endMs > episode.startMs)
    .map((s) => ({ ...s, startMs: Math.max(s.startMs, episode.startMs), endMs: Math.min(s.endMs, episode.endMs) }));
}

/** Total length of a set of intervals, overlaps counted once. */
export function unionMillis(intervals: [number, number][]): number {
  let end = -Infinity;
  let total = 0;
  for (const [a, b] of intervals.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])) {
    total += Math.max(0, b - Math.max(a, end));
    end = Math.max(end, b);
  }
  return total;
}

/** True when the stages cover the whole episode, all known kinds, and no two different kinds overlap. */
export function completeStages(episode: SleepEpisode, stages: SleepStageRecord[]): boolean {
  const rows = stagesFor(episode, stages).sort((a, b) => a.startMs - b.startMs);
  const latestEnd = new Map<number, number>();
  let contradictory = false;
  for (const row of rows) {
    for (const [kind, end] of latestEnd) if (kind !== row.kind && end > row.startMs) contradictory = true;
    latestEnd.set(row.kind, Math.max(latestEnd.get(row.kind) ?? -Infinity, row.endMs));
  }
  return (
    !contradictory &&
    rows.length > 0 &&
    rows.every((r) => r.kind >= SleepStage.awake && r.kind <= SleepStage.rem) &&
    unionMillis(rows.map((r) => [r.startMs, r.endMs])) === episode.endMs - episode.startMs
  );
}

/** Number of separate awake periods (adjacent or overlapping awake bins count once). */
export function awakenings(episode: SleepEpisode, stages: SleepStageRecord[]): number {
  let end = -Infinity;
  let count = 0;
  for (const s of stagesFor(episode, stages).filter((x) => x.kind === SleepStage.awake).sort((a, b) => a.startMs - b.startMs)) {
    if (s.startMs > end) count++;
    end = Math.max(end, s.endMs);
  }
  return count;
}

/** Time asleep across episodes, overlaps counted once. */
export function sleepMillis(episodes: SleepEpisode[], stages: SleepStageRecord[]): number {
  return unionMillis(
    episodes.flatMap((e): [number, number][] =>
      completeStages(e, stages)
        ? stagesFor(e, stages).filter((s) => s.kind !== SleepStage.awake).map((s) => [s.startMs, s.endMs])
        : [[e.startMs, e.endMs]],
    ),
  );
}

/** Minutes asleep for a day: episodes that END inside [dayStartMs, dayEndMs). Null if none. */
export function sleepMinutesForDay(episodes: SleepEpisode[], stages: SleepStageRecord[], dayStartMs: number, dayEndMs: number): number | null {
  const day = episodes.filter((e) => e.endMs >= dayStartMs && e.endMs < dayEndMs);
  return day.length ? Math.floor(sleepMillis(day, stages) / 60_000) : null;
}
