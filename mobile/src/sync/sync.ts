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
      for (const r of steps) await db.runAsync('UPDATE steps SET uploaded = 1 WHERE start_ms = ? AND steps = ?', r.start_ms, r.steps);
      for (const r of vitals) await db.runAsync('UPDATE vitals SET uploaded = 1 WHERE type = ? AND start_ms = ? AND value IS ?', r.type, r.start_ms, r.value);
      for (const r of episodes) await db.runAsync('UPDATE sleep_episodes SET uploaded = 1 WHERE id = ? AND end_ms = ?', r.id, r.end_ms);
      for (const r of stages) await db.runAsync('UPDATE sleep_stages SET uploaded = 1 WHERE sleep_id = ? AND start_ms = ? AND end_ms = ?', r.sleep_id, r.start_ms, r.end_ms);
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
  next: number;
  more: boolean;
};

/** iPad: download records changed since the last download into the local store (marked as uploaded). */
export async function downloadNew(db: HealthDb, deps: SyncDeps): Promise<{ received: number }> {
  const fetchFn = deps.fetchFn ?? (fetch as unknown as FetchFn);
  let received = 0;
  for (let round = 0; round < 50; round++) {
    const token = await deps.getToken();
    if (!token) break;
    const since = Number((await getSetting(db, 'sync.since')) ?? 0);
    const res = await fetchFn(`${deps.apiUrl}/api/records?since=${since}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const r = (await res.json()) as ServerRecords;
    await saveRecords(
      db,
      {
        steps: r.steps,
        vitals: r.vitals.map((v) => ({ ...v, score: null })),
        sleepEpisodes: r.sleepEpisodes,
        sleepStages: r.sleepStages,
      },
      Date.now(),
      { uploaded: true },
    );
    received += r.steps.length + r.vitals.length + r.sleepEpisodes.length + r.sleepStages.length;
    await setSetting(db, 'sync.since', String(r.next));
    if (!r.more) break;
  }
  return { received };
}
