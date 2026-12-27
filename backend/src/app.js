/**
 * MyTracker sync API (Cycle 6). `requireUser` sets req.userId from the verified Clerk session
 * token (src/auth.js); tests inject a fake. The user id NEVER comes from the URL or body (D-072).
 */
import express from 'express';
import mongoose from 'mongoose';
import { rateLimit as limiter } from 'express-rate-limit';

import { SleepEpisode, SleepStage, Step, Vital } from './models.js';
import { cleanBatch, MAX_BATCH } from './validate.js';

const collections = [
  { key: 'steps', model: Step, keys: ['startMs'] },
  { key: 'vitals', model: Vital, keys: ['type', 'startMs'] },
  { key: 'sleepEpisodes', model: SleepEpisode, keys: ['id'] },
  { key: 'sleepStages', model: SleepStage, keys: ['sleepId', 'startMs', 'endMs'] },
];

export function createApp({ requireUser, rateLimit = { windowMs: 60_000, limit: 120 } }) {
  // requireUser may be one middleware or a list (Clerk's middleware + our check).
  // Per signed-in user: at most `limit` data requests per window (a stolen token can't flood the free server).
  const perUser = limiter({ ...rateLimit, keyGenerator: (req) => req.userId, standardHeaders: 'draft-8', legacyHeaders: false, validate: false });
  const guard = [...(Array.isArray(requireUser) ? requireUser : [requireUser]), perUser];
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // Public: used by the keep-awake ping (D-072). Says nothing about data.
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

  // Upload a batch from the phone. Upserts: sending the same records twice changes nothing.
  app.post('/api/sync', ...guard, async (req, res, next) => {
    try {
      const { batch, skipped, error } = cleanBatch(req.body);
      if (error) return res.status(400).json({ error });
      const counts = {};
      for (const { key, model, keys } of collections) {
        const ops = batch[key].map((r) => ({
          updateOne: {
            filter: Object.fromEntries([['userId', req.userId], ...keys.map((k) => [k, r[k]])]),
            update: { $set: { ...r, userId: req.userId } },
            upsert: true,
          },
        }));
        counts[key] = ops.length ? (await model.bulkWrite(ops, { ordered: false })).upsertedCount : 0;
      }
      res.json({ ok: true, inserted: counts, skipped });
    } catch (e) {
      next(e);
    }
  });

  // Download for the iPad (BUG-008): a cursor per collection remembers (time, id) of the last row
  // sent, so pages never skip rows, even many sharing one millisecond. Once caught up, the cursor
  // steps back 60 s: rows still being written during a read are fetched next time (saves are
  // idempotent, so re-sending a minute is harmless). The cursor is opaque to the app.
  app.get('/api/records', ...guard, async (req, res, next) => {
    try {
      const cursor = decodeCursor(req.query.cursor);
      if (!cursor) return res.status(400).json({ error: 'Bad cursor' });
      const limit = Math.min(MAX_BATCH, Math.max(1, Number(req.query.limit) || MAX_BATCH));
      const out = {};
      const nextCursor = {};
      let more = false;
      for (const { key, model } of collections) {
        const [t, id] = cursor[key] ?? [0, null];
        const after = id
          ? { $or: [{ updatedAt: { $gt: new Date(t) } }, { updatedAt: new Date(t), _id: { $gt: new mongoose.Types.ObjectId(id) } }] }
          : { updatedAt: { $gte: new Date(t) } };
        const docs = await model.find({ userId: req.userId, ...after }, { userId: 0 }).sort({ updatedAt: 1, _id: 1 }).limit(limit).lean();
        const last = docs[docs.length - 1];
        if (docs.length === limit) {
          more = true;
          nextCursor[key] = [new Date(last.updatedAt).getTime(), String(last._id)];
        } else {
          const newest = last ? new Date(last.updatedAt).getTime() : t;
          nextCursor[key] = [Math.max(0, newest - OVERLAP_MS), null];
        }
        out[key] = docs.map(({ updatedAt, _id, ...r }) => r);
      }
      res.json({ ...out, cursor: encodeCursor(nextCursor), more });
    } catch (e) {
      next(e);
    }
  });

  // No stack traces or internals in responses.
  app.use((err, _req, res, _next) => {
    // Log only what went wrong, never the failed records (they can hold health values).
    console.error('request failed:', err?.name, err?.code ?? '', err?.message);
    res.status(500).json({ error: 'Server error' });
  });

  return app;
}

const OVERLAP_MS = 60_000;

function encodeCursor(c) {
  return Buffer.from(JSON.stringify(c)).toString('base64url');
}

/** {} for no cursor; null if it isn't one of ours. Values are checked before they reach a query. */
function decodeCursor(raw) {
  if (raw === undefined || raw === '') return {};
  if (typeof raw !== 'string' || raw.length > 2000) return null;
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
    for (const [k, v] of Object.entries(c)) {
      if (!collections.some((x) => x.key === k)) return null;
      if (!Array.isArray(v) || v.length !== 2 || !Number.isFinite(v[0]) || v[0] < 0) return null;
      if (v[1] !== null && !(typeof v[1] === 'string' && /^[a-f0-9]{24}$/.test(v[1]))) return null;
    }
    return c;
  } catch {
    return null;
  }
}

