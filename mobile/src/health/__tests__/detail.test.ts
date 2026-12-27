import { SleepStage } from '../../band/protocol/sleep';
import { heartDay, rangesByDay, sleepDay, sleepNight, stepsByDay } from '../detail';
import { migrate, saveRecords, type HealthRecords } from '../store';
import { maxHeartRate, zoneOf } from '../zones';
import { nodeDb } from './node-db';

const day = Date.UTC(2026, 11, 26);
const H = 3_600_000;
const M = 60_000;
const empty: HealthRecords = { steps: [], vitals: [], sleepEpisodes: [], sleepStages: [] };
const hr = (startMs: number, value: number) => ({ type: 10, startMs, endMs: startMs, value, min: value, max: value, score: null, uuid: null });
const step = (startMs: number, steps: number) => ({ startMs, steps, walk: steps, run: 0, meters: steps * 0.7, kcal: 1, durationMs: M });

async function db() {
  const d = nodeDb();
  await migrate(d);
  return d;
}

describe('heart-rate zones (D-052)', () => {
  it('max = 220 − age from the birth year; age 30 assumed without one', () => {
    expect(maxHeartRate(1996, day)).toEqual({ max: 190, assumed: false });
    expect(maxHeartRate(null, day)).toEqual({ max: 190, assumed: true });
  });
  it('rest < 50 %, light 50–70 %, hard > 70 % of max', () => {
    expect(zoneOf(94, 190)).toBe('rest');
    expect(zoneOf(95, 190)).toBe('light');
    expect(zoneOf(133, 190)).toBe('light');
    expect(zoneOf(134, 190)).toBe('hard');
  });
});

describe('detail queries', () => {
  it('heartDay: readings in order, min/max/latest, minutes per zone (gaps over 10 min not counted)', async () => {
    const d = await db();
    await saveRecords(d, { ...empty, vitals: [hr(day + 8 * H, 60), hr(day + 8 * H + 5 * M, 100), hr(day + 8 * H + 10 * M, 150), hr(day + 12 * H, 70), hr(day - H, 40)] }, day + 13 * H);
    const r = await heartDay(d, day, day + 24 * H, 190);
    expect(r.readings.map((x) => x.bpm)).toEqual([60, 100, 150, 70]);
    expect(r).toMatchObject({ min: 60, max: 150, latest: { bpm: 70, atMs: day + 12 * H } });
    // 60 → rest for 5 min, 100 → light for 5 min, 150 → hard: next gap is 3 h 50, so 0; 70: last reading, 0.
    expect(r.zoneMinutes).toEqual({ rest: 5, light: 5, hard: 0 });
  });

  it('heartDay with no readings', async () => {
    expect(await heartDay(await db(), day, day + 24 * H, 190)).toEqual({ readings: [], min: null, max: null, latest: null, zoneMinutes: { rest: 0, light: 0, hard: 0 } });
  });

  it('rangesByDay: lowest and highest heart rate per day', async () => {
    const d = await db();
    await saveRecords(d, { ...empty, vitals: [hr(day - 20 * H, 55), hr(day - 18 * H, 120), hr(day + 9 * H, 64)] }, day + 13 * H);
    expect(await rangesByDay(d, [day - 24 * H, day, day + 24 * H])).toEqual([{ min: 55, max: 120 }, { min: 64, max: 64 }]);
  });

  it('stepsByDay: steps and distance per day, zero for empty days', async () => {
    const d = await db();
    await saveRecords(d, { ...empty, steps: [step(day - 3 * H, 100), step(day + 9 * H, 40), step(day + 9 * H + M, 60)] }, day + 13 * H);
    expect(await stepsByDay(d, [day - 48 * H, day - 24 * H, day, day + 24 * H])).toEqual([
      { steps: 0, meters: 0 },
      { steps: 100, meters: 70 },
      { steps: 100, meters: 70 },
    ]);
  });

  it('sleepNight: the episode ending in the day, its stages and totals per stage', async () => {
    const d = await db();
    const night = { id: 'n', startMs: day - 2 * H, endMs: day + 6 * H, score: 81 };
    const stages = [
      { sleepId: 'n', startMs: night.startMs, endMs: night.startMs + H, kind: SleepStage.light },
      { sleepId: 'n', startMs: night.startMs + H, endMs: night.startMs + 3 * H, kind: SleepStage.deep },
      { sleepId: 'n', startMs: night.startMs + 3 * H, endMs: night.startMs + 3 * H + 30 * M, kind: SleepStage.awake },
      { sleepId: 'n', startMs: night.startMs + 3 * H + 30 * M, endMs: night.endMs, kind: SleepStage.rem },
    ];
    await saveRecords(d, { ...empty, sleepEpisodes: [night], sleepStages: stages }, day + 12 * H);
    const r = await sleepNight(d, day, day + 24 * H);
    expect(r).toMatchObject({
      bedMs: night.startMs, wakeMs: night.endMs, score: 81, asleepMinutes: 450, awakenings: 1, stagesComplete: true,
      minutesByStage: { awake: 30, rem: 270, light: 60, deep: 120 },
    });
    expect(r?.stages).toHaveLength(4);
  });

  it('sleepNight: null without a night; total only when stages are missing', async () => {
    const d = await db();
    expect(await sleepNight(d, day, day + 24 * H)).toBeNull();
    await saveRecords(d, { ...empty, sleepEpisodes: [{ id: 'x', startMs: day - H, endMs: day + 5 * H, score: null }] }, day + 12 * H);
    expect(await sleepNight(d, day, day + 24 * H)).toMatchObject({ asleepMinutes: 360, stagesComplete: false, stages: [] });
  });

  it('sleepDay: a nap after the night stays a nap, the night is the hero, total matches Today (BUG-012)', async () => {
    const d = await db();
    const night = { id: 'n', startMs: day - 2 * H, endMs: day + 4 * H, score: null };
    const nap = { id: 'p', startMs: day + 10 * H, endMs: day + 12 * H, score: null };
    await saveRecords(d, { ...empty, sleepEpisodes: [night, nap] }, day + 14 * H);
    const r = await sleepDay(d, day, day + 24 * H);
    expect(r?.night).toMatchObject({ bedMs: night.startMs, wakeMs: night.endMs, asleepMinutes: 360 });
    expect(r?.naps).toEqual([{ bedMs: nap.startMs, wakeMs: nap.endMs, asleepMinutes: 120 }]);
    expect(r?.totalMinutes).toBe(480);
    expect((await sleepNight(d, day, day + 24 * H))?.bedMs).toBe(night.startMs);
  });
});
