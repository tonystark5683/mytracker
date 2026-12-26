/**
 * Input checks for uploads (never trust the client). Unknown fields are dropped; numbers must be
 * finite; strings are short; a batch has a size limit. Returns cleaned records or an error message.
 */
export const MAX_BATCH = 5000;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v, max = 64) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);
const opt = (v) => (v === null || v === undefined ? null : num(v));

const shapes = {
  steps: (r) => {
    const startMs = num(r.startMs);
    if (startMs === null) return null;
    return { startMs, steps: opt(r.steps), walk: opt(r.walk), run: opt(r.run), meters: opt(r.meters), kcal: opt(r.kcal), durationMs: opt(r.durationMs) };
  },
  vitals: (r) => {
    const type = num(r.type);
    const startMs = num(r.startMs);
    if (type === null || startMs === null) return null;
    return { type, startMs, measuredMs: opt(r.measuredMs), endMs: opt(r.endMs), value: opt(r.value), min: opt(r.min), max: opt(r.max), uuid: r.uuid == null ? null : str(r.uuid) };
  },
  sleepEpisodes: (r) => {
    const id = str(r.id, 128);
    if (id === null) return null;
    return { id, startMs: opt(r.startMs), endMs: opt(r.endMs), score: opt(r.score) };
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
  for (const [key, shape] of Object.entries(shapes)) {
    const list = body[key] ?? [];
    if (!Array.isArray(list)) return { error: `${key} must be an array` };
    total += list.length;
    if (total > MAX_BATCH) return { error: `At most ${MAX_BATCH} records per upload` };
    const cleaned = [];
    for (const r of list) {
      const c = r && typeof r === 'object' ? shape(r) : null;
      if (!c) return { error: `Invalid record in ${key}` };
      cleaned.push(c);
    }
    out[key] = cleaned;
  }
  return { batch: out };
}
