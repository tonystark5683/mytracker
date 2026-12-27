/**
 * Band lab "Settings test" (Cycle 7, D-084): on the real band, change each setting, read it back,
 * then put it back as it was. Every step and result goes to the protocol log the owner shares.
 * Pure logic over a small driver, so it can be unit-tested with a fake band.
 */
import type { Output, BandEvent, BandSession } from './protocol/session';
import { type BandSettings, readBackRequest, type SettingChange } from './protocol/settings';
import { faceLabel, type WatchFace } from './protocol/faces';

export type TestDriver = {
  /** Run a session call and send its writes (like band-link's run()). */
  run: (fn: (s: BandSession) => Output) => void;
  /** Resolve with the first matching event, or null after `ms`. */
  waitFor: <T extends BandEvent['type']>(type: T, ms: number, match?: (e: Extract<BandEvent, { type: T }>) => boolean) => Promise<Extract<BandEvent, { type: T }> | null>;
  log: (text: string) => void;
  pause: (ms: number) => Promise<void>;
};

export type TestResult = { name: string; ok: boolean | null; detail: string };

const REPLY_MS = 6_000;

async function readAll(d: TestDriver): Promise<BandSettings | null> {
  const wait = d.waitFor('settings', REPLY_MS);
  d.run((s) => s.requestSettings());
  return (await wait)?.settings ?? null;
}

/** Change, wait for the read-back, report, restore. */
async function check(d: TestDriver, results: TestResult[], name: string, change: SettingChange, restore: SettingChange, look?: string) {
  const readable = readBackRequest(change.key) !== null;
  const wait = readable ? d.waitFor('settings', REPLY_MS) : Promise.resolve(null);
  d.run((s) => s.changeSetting(change));
  const got = (await wait)?.settings[change.key];
  if (look) {
    d.log(`TEST look at the band: ${look}`);
    await d.pause(5_000);
  }
  if (!readable) {
    results.push({ name, ok: null, detail: 'band cannot report it: check by eye' });
    d.log(`TEST ?? ${name}: the band can't report this one; did you see it change?`);
  } else {
    const ok = got === change.value;
    results.push({ name, ok, detail: `set ${String(change.value)}, read ${String(got)}` });
    d.log(`TEST ${ok ? 'OK ' : 'BAD'} ${name}: set ${String(change.value)}, read ${String(got)}`);
  }
  d.run((s) => s.changeSetting(restore));
  await d.pause(800);
}

export type TestOptions = { goals?: { steps: number; activeMinutes: number; uuid: string } };

export async function runSettingsTest(d: TestDriver, opts: TestOptions = {}): Promise<TestResult[]> {
  const results: TestResult[] = [];
  d.log('TEST settings test started: every change is put back at the end');
  const before = await readAll(d);
  if (!before) {
    d.log('TEST BAD read all settings: no reply');
    return [{ name: 'read all settings', ok: false, detail: 'no reply' }];
  }
  d.log(`TEST OK  read all settings: ${JSON.stringify(before)}`);
  results.push({ name: 'read all settings', ok: true, detail: JSON.stringify(before) });

  const b0 = before.brightness ?? 7;
  const b1 = b0 === 3 ? 8 : 3;
  await check(d, results, 'brightness', { key: 'brightness', value: b1 }, { key: 'brightness', value: b0 }, `brightness level ${b1}`);

  for (const key of ['alwaysOn', 'raiseToWake', 'touchToWake', 'autoBrightness'] as const) {
    const v0 = before[key];
    if (v0 === undefined) {
      results.push({ name: key, ok: null, detail: 'not reported by the band' });
      continue;
    }
    await check(d, results, key, { key, value: !v0 }, { key, value: v0 }, key === 'alwaysOn' ? `always-on display ${v0 ? 'OFF' : 'ON'} (lower your wrist)` : undefined);
  }
  // Auto brightness on → off leaves the level wherever auto put it (2026-12-27 log): put it back.
  d.run((s) => s.changeSetting({ key: 'brightness', value: b0 }));
  await d.pause(800);

  const t0 = before.timeoutSeconds ?? 15;
  const t1 = t0 === 7 ? 10 : 7;
  await check(d, results, 'screen timeout', { key: 'timeoutSeconds', value: t1 }, { key: 'timeoutSeconds', value: t0 });

  const v0 = before.vibration ?? 0;
  await check(d, results, 'vibration', { key: 'vibration', value: v0 ? 0 : 1 }, { key: 'vibration', value: v0 });

  for (const key of ['rightWrist', 'buttonOnRight'] as const) {
    const w0 = before[key];
    if (w0 === undefined) continue;
    await check(d, results, key, { key, value: !w0 }, { key, value: w0 });
  }

  // Sleep and theatre mode: left out, the band ignores them (D-086).

  // Watch faces: list, switch to another for a few seconds, switch back.
  const facesWait = d.waitFor('faces', REPLY_MS);
  d.run((s) => s.requestFaces());
  let faces: WatchFace[] | null = (await facesWait)?.faces ?? null;
  if (!faces) faces = (await d.waitFor('faces', REPLY_MS))?.faces ?? null; // the installed-list retry
  results.push({ name: 'list watch faces', ok: !!faces?.length, detail: faces ? faces.map(faceLabel).join(', ') : 'no reply' });
  d.log(`TEST ${faces?.length ? 'OK ' : 'BAD'} list watch faces: ${faces ? faces.map((f) => `${faceLabel(f)}${f.current ? ' (current)' : ''}`).join(', ') : 'no reply'}`);
  const cur = faces?.find((f) => f.current);
  const other = faces?.find((f) => !f.current);
  if (cur && other) {
    const sel = d.waitFor('face-selected', REPLY_MS);
    d.run((s) => s.selectFace(other));
    const r = await sel;
    d.log(`TEST look at the band: watch face ${faceLabel(other)}`);
    await d.pause(5_000);
    const ok = r?.wireId === other.wireId && r.changed;
    results.push({ name: 'switch watch face', ok, detail: `to ${faceLabel(other)}` });
    d.log(`TEST ${ok ? 'OK ' : 'BAD'} switch watch face to ${faceLabel(other)}`);
    d.run((s) => s.selectFace(cur));
    await d.waitFor('face-selected', REPLY_MS);
  }

  // Goals (D-080): set the app's goals on the band. Not put back: this is what the app will do anyway.
  if (opts.goals) {
    const g = opts.goals;
    const wait = d.waitFor('goals-result', 10_000);
    d.run((s) => s.setGoals({ steps: g.steps, activeMinutes: g.activeMinutes }, g.uuid, Date.now()));
    const r = await wait;
    const ok = r ? r.accepted : null;
    results.push({ name: 'set goals', ok, detail: `${g.steps} steps, ${g.activeMinutes} active min` });
    d.log(`TEST ${ok ? 'OK ' : ok === false ? 'BAD' : '?? '} set goals ${g.steps} steps / ${g.activeMinutes} active min${r ? '' : ' (no reply; is the health channel ready?)'}`);
    if (r) {
      d.log(`TEST look at the band: its daily goals should be ${g.steps} steps / ${g.activeMinutes} min`);
      await d.pause(4_000);
    }
  }

  // Find my band: ring 8 s, then stop. Only the owner can see whether it rang.
  d.log('TEST look at the band: it should ring "Find my band" for 8 s');
  d.run((s) => s.findBand());
  await d.pause(8_000);
  d.run((s) => s.stopFindBand());
  results.push({ name: 'find my band', ok: null, detail: 'owner checks it rang and stopped' });

  const after = await readAll(d);
  const diff = after ? (Object.keys(before) as (keyof BandSettings)[]).filter((k) => after[k] !== before[k]) : ['no reply'];
  const restored = diff.length === 0;
  results.push({ name: 'everything put back', ok: restored, detail: restored ? '' : `different: ${diff.join(', ')}` });
  d.log(`TEST ${restored ? 'OK ' : 'BAD'} everything put back${restored ? '' : `: different ${diff.join(', ')}`}`);
  const bad = results.filter((r) => r.ok === false).length;
  d.log(`TEST done: ${results.filter((r) => r.ok).length} OK, ${bad} BAD, ${results.filter((r) => r.ok === null).length} to check by eye`);
  return results;
}
