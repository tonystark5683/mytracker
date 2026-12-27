/**
 * Input checks for uploads (never trust the client). Unknown fields are dropped; numbers must be
 * finite; strings are short; a batch has a size limit. Invalid records are SKIPPED (counted), so one
 * bad row can't block every later upload (BUG-008). Fields the phone stores as NOT NULL are required.
 */
export const MAX_BATCH = 5000;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v, max = 64) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
const opt = (v) => (v === null || v === undefined ? null : num(v));

const shapes = {
  steps: (r) => {
    const startMs = num(r.startMs);
    if (startMs === null) return null;
    const f = { steps: num(r.steps), walk: num(r.walk), run: num(r.run), meters: num(r.meters), kcal: num(r.kcal), durationMs: num(r.durationMs) };
    if (Object.values(f).some((v) => v === null)) return null;
    return { startMs, ...f };
  },
  vitals: (r) => {
    const type = num(r.type);
    const startMs = num(r.startMs);
    if (type === null || startMs === null) return null;
    return { type, startMs, measuredMs: opt(r.measuredMs), endMs: opt(r.endMs), value: opt(r.value), min: opt(r.min), max: opt(r.max), uuid: r.uuid == null ? null : str(r.uuid) };
  },
  sleepEpisodes: (r) => {
    const id = str(r.id, 128);
    const startMs = num(r.startMs);
    const endMs = num(r.endMs);
    if (id === null || startMs === null || endMs === null) return null;
    return { id, startMs, endMs, score: opt(r.score) };
  },
  sleepStages: (r) => {
    const sleepId = str(r.sleepId, 128);
    const startMs = num(r.startMs);
    const endMs = num(r.endMs);
    if (sleepId === null || startMs === null || endMs === null) return null;
    return { sleepId, startMs, endMs, kind: opt(r.kind) };
  },
};

export function cleanBatch(body) {
  if (!body || typeof body !== 'object') return { error: 'Body must be a JSON object' };
  const out = {};
  let total = 0;
  let skipped = 0;
  for (const [key, shape] of Object.entries(shapes)) {
    const list = body[key] ?? [];
    if (!Array.isArray(list)) return { error: `${key} must be an array` };
    total += list.length;
    if (total > MAX_BATCH) return { error: `At most ${MAX_BATCH} records per upload` };
    const cleaned = [];
    for (const r of list) {
      const c = r && typeof r === 'object' && !Array.isArray(r) ? shape(r) : null;
      if (c) cleaned.push(c);
      else skipped += 1;
    }
    out[key] = cleaned;
  }
  return { batch: out, skipped };
}
