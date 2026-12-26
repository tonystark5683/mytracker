/**
 * Phone ↔ server sync (Cycle 6, D-071..D-073). The phone uploads records not yet on the server;
 * the iPad downloads what changed since its last download. Every request carries the Clerk session
 * token; the server takes the user from it. Server: backend/ (https://mytracker-wshu.onrender.com).
 */
import { getSetting, type HealthDb, saveRecords, setSetting } from '../health/store';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'https://mytracker-wshu.onrender.com';

/** The parts of fetch we use (tests pass a fake). */
export type FetchFn = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export type SyncDeps = { apiUrl: string; getToken: () => Promise<string | null>; fetchFn?: FetchFn };

const BATCH = 500;

type StepRow = { start_ms: number; steps: number; walk: number; run: number; meters: number; kcal: number; duration_ms: number };
type VitalRow = { type: number; start_ms: number; measured_ms: number; end_ms: number | null; value: number | null; min: number | null; max: number | null; uuid: string | null };
type EpisodeRow = { id: string; start_ms: number; end_ms: number; score: number | null };
type StageRow = { sleep_id: string; start_ms: number; end_ms: number; kind: number };

/** Upload everything not yet on the server, in batches. Throws if offline (nothing is marked then). */
export async function uploadPending(db: HealthDb, deps: SyncDeps): Promise<{ sent: number }> {
  const fetchFn = deps.fetchFn ?? (fetch as unknown as FetchFn);
  let sent = 0;
  for (let round = 0; round < 50; round++) {
    const steps = await db.getAllAsync<StepRow>('SELECT * FROM steps WHERE uploaded = 0 LIMIT ?', BATCH);
    const vitals = await db.getAllAsync<VitalRow>('SELECT * FROM vitals WHERE uploaded = 0 LIMIT ?', BATCH);
    const episodes = await db.getAllAsync<EpisodeRow>('SELECT * FROM sleep_episodes WHERE uploaded = 0 LIMIT ?', BATCH);
    const stages = await db.getAllAsync<StageRow>('SELECT * FROM sleep_stages WHERE uploaded = 0 LIMIT ?', BATCH);
    const count = steps.length + vitals.length + episodes.length + stages.length;
    if (count === 0) break;
    const token = await deps.getToken();
    if (!token) break; // not signed in: try again later
    const res = await fetchFn(`${deps.apiUrl}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        steps: steps.map((r) => ({ startMs: r.start_ms, steps: r.steps, walk: r.walk, run: r.run, meters: r.meters, kcal: r.kcal, durationMs: r.duration_ms })),
        vitals: vitals.map((r) => ({ type: r.type, startMs: r.start_ms, measuredMs: r.measured_ms, endMs: r.end_ms, value: r.value, min: r.min, max: r.max, uuid: r.uuid })),
        sleepEpisodes: episodes.map((r) => ({ id: r.id, startMs: r.start_ms, endMs: r.end_ms, score: r.score })),
        sleepStages: stages.map((r) => ({ sleepId: r.sleep_id, startMs: r.start_ms, endMs: r.end_ms, kind: r.kind })),
      }),
    });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    // Mark only rows still holding the values we sent: a row changed meanwhile goes up next time.
    await db.withTransactionAsync(async () => {
      // Every column that was sent must still match (BUG-008).
      for (const r of steps)
        await db.runAsync(
          'UPDATE steps SET uploaded = 1 WHERE start_ms = ? AND steps = ? AND walk = ? AND run = ? AND meters = ? AND kcal = ? AND duration_ms = ?',
          r.start_ms, r.steps, r.walk, r.run, r.meters, r.kcal, r.duration_ms,
        );
      for (const r of vitals)
        await db.runAsync(
          'UPDATE vitals SET uploaded = 1 WHERE type = ? AND start_ms = ? AND measured_ms = ? AND end_ms IS ? AND value IS ? AND min IS ? AND max IS ? AND uuid IS ?',
          r.type, r.start_ms, r.measured_ms, r.end_ms, r.value, r.min, r.max, r.uuid,
        );
      for (const r of episodes)
        await db.runAsync('UPDATE sleep_episodes SET uploaded = 1 WHERE id = ? AND start_ms = ? AND end_ms = ? AND score IS ?', r.id, r.start_ms, r.end_ms, r.score);
      for (const r of stages)
        await db.runAsync('UPDATE sleep_stages SET uploaded = 1 WHERE sleep_id = ? AND start_ms = ? AND end_ms = ? AND kind = ?', r.sleep_id, r.start_ms, r.end_ms, r.kind);
    });
    sent += count;
  }
  return { sent };
}

type ServerRecords = {
  steps: { startMs: number; steps: number; walk: number; run: number; meters: number; kcal: number; durationMs: number }[];
  vitals: { type: number; startMs: number; endMs: number | null; value: number | null; min: number | null; max: number | null; uuid: string | null }[];
  sleepEpisodes: { id: string; startMs: number; endMs: number; score: number | null }[];
  sleepStages: { sleepId: string; startMs: number; endMs: number; kind: number }[];
  cursor: string;
  more: boolean;
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** iPad: download records changed since the last download into the local store (marked as uploaded). */
export async function downloadNew(db: HealthDb, deps: SyncDeps): Promise<{ received: number }> {
  const fetchFn = deps.fetchFn ?? (fetch as unknown as FetchFn);
  let received = 0;
  for (let round = 0; round < 50; round++) {
    const token = await deps.getToken();
    if (!token) break;
    const cursor = (await getSetting(db, 'sync.cursor')) ?? '';
    const res = await fetchFn(`${deps.apiUrl}/api/records?cursor=${encodeURIComponent(cursor)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const r = (await res.json()) as ServerRecords;
    // Skip incomplete records instead of failing the whole download forever (BUG-008).
    await saveRecords(
      db,
      {
        steps: r.steps.filter((s) => [s.startMs, s.steps, s.walk, s.run, s.meters, s.kcal, s.durationMs].every(isNum)),
        vitals: r.vitals.filter((v) => isNum(v.type) && isNum(v.startMs)).map((v) => ({ ...v, score: null })),
        sleepEpisodes: r.sleepEpisodes.filter((e) => typeof e.id === 'string' && isNum(e.startMs) && isNum(e.endMs)),
        sleepStages: r.sleepStages.filter((s) => typeof s.sleepId === 'string' && isNum(s.startMs) && isNum(s.endMs) && isNum(s.kind)),
      },
      Date.now(),
      { uploaded: true },
    );
    received += r.steps.length + r.vitals.length + r.sleepEpisodes.length + r.sleepStages.length;
    await setSetting(db, 'sync.cursor', r.cursor);
    if (!r.more) break;
  }
  return { received };
}
