import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';

// A fake of the Clerk check: the header names the user; no header = 401 (like the real one).
const fakeAuth = (req, res, next) => {
  const u = req.get('x-test-user');
  if (!u) return res.status(401).json({ error: 'Sign in required' });
  req.userId = u;
  next();
};

let mongo;
const app = createApp({ requireUser: fakeAuth });
const as = (u) => ({ 'x-test-user': u });
const step = (startMs, steps) => ({ startMs, steps, walk: steps, run: 0, meters: steps * 0.7, kcal: 1, durationMs: 60000 });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'test' });
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
});

describe('MyTracker API', () => {
  it('health is public', async () => {
    expect((await request(app).get('/api/health')).body).toEqual({ status: 'ok' });
  });

  it('data routes need a signed-in user', async () => {
    expect((await request(app).post('/api/sync').send({})).status).toBe(401);
    expect((await request(app).get('/api/records')).status).toBe(401);
  });

  it('upload is idempotent: the same batch twice stores each record once', async () => {
    const batch = { steps: [step(1000, 46), step(61000, 64)], vitals: [{ type: 10, startMs: 5000, value: 72 }], sleepEpisodes: [{ id: 'n', startMs: 1, endMs: 2, score: 80 }], sleepStages: [{ sleepId: 'n', startMs: 1, endMs: 2, kind: 40002 }] };
    const first = await request(app).post('/api/sync').set(as('alice')).send(batch);
    expect(first.body).toEqual({ ok: true, inserted: { steps: 2, vitals: 1, sleepEpisodes: 1, sleepStages: 1 } });
    const second = await request(app).post('/api/sync').set(as('alice')).send(batch);
    expect(second.body.inserted).toEqual({ steps: 0, vitals: 0, sleepEpisodes: 0, sleepStages: 0 });
    const { body } = await request(app).get('/api/records?since=0').set(as('alice'));
    expect(body.steps.map((s) => s.steps)).toEqual([46, 64]);
    expect(body.vitals).toHaveLength(1);
  });

  it('a resent record replaces the old values', async () => {
    await request(app).post('/api/sync').set(as('alice')).send({ steps: [step(1000, 10)] });
    await request(app).post('/api/sync').set(as('alice')).send({ steps: [step(1000, 12)] });
    const { body } = await request(app).get('/api/records').set(as('alice'));
    expect(body.steps).toEqual([expect.objectContaining({ startMs: 1000, steps: 12 })]);
  });

  it('users never see each other\'s data', async () => {
    await request(app).post('/api/sync').set(as('alice')).send({ steps: [step(1000, 10)] });
    const { body } = await request(app).get('/api/records').set(as('bob'));
    expect(body.steps).toEqual([]);
  });

  it('download only returns records changed after `since`', async () => {
    await request(app).post('/api/sync').set(as('alice')).send({ steps: [step(1000, 10)] });
    const first = await request(app).get('/api/records?since=0').set(as('alice'));
    await new Promise((r) => setTimeout(r, 20));
    await request(app).post('/api/sync').set(as('alice')).send({ steps: [step(2000, 20)] });
    const { body } = await request(app).get(`/api/records?since=${first.body.next}`).set(as('alice'));
    expect(body.steps.map((s) => s.startMs)).toEqual([2000]);
  });

  it('rejects bad input and does not leak details', async () => {
    expect((await request(app).post('/api/sync').set(as('alice')).send({ steps: 'x' })).status).toBe(400);
    expect((await request(app).post('/api/sync').set(as('alice')).send({ steps: [{ startMs: 'NaN' }] })).body).toEqual({ error: 'Invalid record in steps' });
    expect((await request(app).post('/api/sync').set(as('alice')).send({ steps: [{ startMs: { $gt: 0 } }] })).status).toBe(400);
    expect((await request(app).get('/api/records?since=-5').set(as('alice'))).status).toBe(400);
  });

  it('a body cannot pick another user', async () => {
    await request(app).post('/api/sync').set(as('alice')).send({ steps: [{ ...step(1000, 10), userId: 'bob' }] });
    expect((await request(app).get('/api/records').set(as('bob'))).body.steps).toEqual([]);
  });
});
