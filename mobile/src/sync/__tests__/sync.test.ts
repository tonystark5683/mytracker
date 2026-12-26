import { nodeDb } from '../../health/__tests__/node-db';
import { migrate, saveRecords, type HealthRecords } from '../../health/store';
import { downloadNew, type FetchFn, uploadPending } from '../sync';

const empty: HealthRecords = { steps: [], vitals: [], sleepEpisodes: [], sleepStages: [] };
const step = (startMs: number, steps: number) => ({ startMs, steps, walk: steps, run: 0, meters: steps * 0.7, kcal: 1, durationMs: 60_000 });

/** A pretend server: keeps uploads, serves them back, can be "offline". */
function fakeServer() {
  const stored: Record<string, unknown[]> = { steps: [], vitals: [], sleepEpisodes: [], sleepStages: [] };
  const calls: { url: string; auth: string | null; body?: unknown }[] = [];
  let offline = false;
  const fetchFn: FetchFn = async (url, init) => {
    calls.push({ url, auth: (init?.headers as Record<string, string>)?.Authorization ?? null, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (offline) throw new Error('Network request failed');
    if (url.endsWith('/api/sync')) {
      const b = JSON.parse(String(init?.body));
      for (const k of Object.keys(stored)) stored[k].push(...b[k]);
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
    return { ok: true, status: 200, json: async () => ({ ...stored, cursor: 'c1', more: false }) };
  };
  return { fetchFn, stored, calls, setOffline: (v: boolean) => (offline = v) };
}

async function db() {
  const d = nodeDb();
  await migrate(d);
  return d;
}
const token = async () => 'tok';

describe('upload to the server (Cycle 6)', () => {
  it('sends new records once, with the Clerk token, then nothing more', async () => {
    const d = await db();
    const srv = fakeServer();
    await saveRecords(d, { ...empty, steps: [step(1000, 46), step(61_000, 64)], vitals: [{ type: 10, startMs: 5, endMs: 5, value: 72, min: 72, max: 72, score: null, uuid: null }] }, 10_000);
    expect(await uploadPending(d, { apiUrl: 'https://api', getToken: token, fetchFn: srv.fetchFn })).toEqual({ sent: 3 });
    expect(srv.calls[0].auth).toBe('Bearer tok');
    expect(srv.stored.steps).toHaveLength(2);
    expect(await uploadPending(d, { apiUrl: 'https://api', getToken: token, fetchFn: srv.fetchFn })).toEqual({ sent: 0 });
  });

  it('a changed record is uploaded again', async () => {
    const d = await db();
    const srv = fakeServer();
    await saveRecords(d, { ...empty, steps: [step(1000, 10)] }, 10_000);
    await uploadPending(d, { apiUrl: 'https://api', getToken: token, fetchFn: srv.fetchFn });
    await saveRecords(d, { ...empty, steps: [step(1000, 12)] }, 10_000);
    expect(await uploadPending(d, { apiUrl: 'https://api', getToken: token, fetchFn: srv.fetchFn })).toEqual({ sent: 1 });
  });

  it('offline: nothing is marked, everything goes next time', async () => {
    const d = await db();
    const srv = fakeServer();
    await saveRecords(d, { ...empty, steps: [step(1000, 10)] }, 10_000);
    srv.setOffline(true);
    await expect(uploadPending(d, { apiUrl: 'https://api', getToken: token, fetchFn: srv.fetchFn })).rejects.toThrow('Network');
    srv.setOffline(false);
    expect(await uploadPending(d, { apiUrl: 'https://api', getToken: token, fetchFn: srv.fetchFn })).toEqual({ sent: 1 });
  });

  it('not signed in: no request', async () => {
    const d = await db();
    const srv = fakeServer();
    await saveRecords(d, { ...empty, steps: [step(1000, 10)] }, 10_000);
    expect(await uploadPending(d, { apiUrl: 'https://api', getToken: async () => null, fetchFn: srv.fetchFn })).toEqual({ sent: 0 });
    expect(srv.calls).toHaveLength(0);
  });
});

const night = Date.UTC(2026, 11, 26, 23, 0, 0);

describe('download for the iPad (D-071)', () => {
  it('stores the server\'s records locally, remembers where it stopped, and never re-uploads them', async () => {
    const phone = await db();
    const ipad = await db();
    const srv = fakeServer();
    await saveRecords(phone, { ...empty, steps: [step(1000, 46)], sleepEpisodes: [{ id: 'n', startMs: night, endMs: night + 7 * 3_600_000, score: 80 }] }, night + 12 * 3_600_000);
    await uploadPending(phone, { apiUrl: 'https://api', getToken: token, fetchFn: srv.fetchFn });
    expect(await downloadNew(ipad, { apiUrl: 'https://api', getToken: token, fetchFn: srv.fetchFn })).toEqual({ received: 2 });
    expect(await ipad.getFirstAsync<{ n: number }>('SELECT steps AS n FROM steps')).toEqual({ n: 46 });
    expect(srv.calls.at(-1)?.url).toBe('https://api/api/records?cursor=');
    await downloadNew(ipad, { apiUrl: 'https://api', getToken: token, fetchFn: srv.fetchFn });
    expect(srv.calls.at(-1)?.url).toBe('https://api/api/records?cursor=c1');
    expect(await uploadPending(ipad, { apiUrl: 'https://api', getToken: token, fetchFn: srv.fetchFn })).toEqual({ sent: 0 });
  });
});
