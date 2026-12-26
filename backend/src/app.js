/**
 * MyTracker sync API (Cycle 6). `requireUser` sets req.userId from the verified Clerk session
 * token (src/auth.js); tests inject a fake. The user id NEVER comes from the URL or body (D-072).
 */
import express from 'express';

import { SleepEpisode, SleepStage, Step, Vital } from './models.js';
import { cleanBatch, MAX_BATCH } from './validate.js';

const collections = [
  { key: 'steps', model: Step, keys: ['startMs'] },
  { key: 'vitals', model: Vital, keys: ['type', 'startMs'] },
  { key: 'sleepEpisodes', model: SleepEpisode, keys: ['id'] },
  { key: 'sleepStages', model: SleepStage, keys: ['sleepId', 'startMs', 'endMs'] },
];

export function createApp({ requireUser }) {
  // requireUser may be one middleware or a list (Clerk's middleware + our check).
  const guard = Array.isArray(requireUser) ? requireUser : [requireUser];
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // Public: used by the keep-awake ping (D-072). Says nothing about data.
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

  // Upload a batch from the phone. Upserts: sending the same records twice changes nothing.
  app.post('/api/sync', ...guard, async (req, res, next) => {
    try {
      const { batch, error } = cleanBatch(req.body);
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
      res.json({ ok: true, inserted: counts });
    } catch (e) {
      next(e);
    }
  });

  // Download for the iPad: everything of this user changed after `since` (ms), oldest first, paged.
  app.get('/api/records', ...guard, async (req, res, next) => {
    try {
      const since = Number(req.query.since ?? 0);
      if (!Number.isFinite(since) || since < 0) return res.status(400).json({ error: 'since must be a time in ms' });
      const out = {};
      let next = since;
      let more = false;
      for (const { key, model } of collections) {
        const docs = await model
          .find({ userId: req.userId, updatedAt: { $gt: new Date(since) } }, { _id: 0, userId: 0 })
          .sort({ updatedAt: 1 })
          .limit(MAX_BATCH)
          .lean();
        if (docs.length === MAX_BATCH) more = true;
        out[key] = docs.map(({ updatedAt, ...r }) => {
          next = Math.max(next, new Date(updatedAt).getTime());
          return r;
        });
      }
      res.json({ ...out, next, more });
    } catch (e) {
      next(e);
    }
  });

  // No stack traces or internals in responses.
  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  });

  return app;
}
