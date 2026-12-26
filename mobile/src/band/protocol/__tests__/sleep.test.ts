import { concat, le32 } from '../bytes';
import {
  awakenings,
  completeStages,
  mergeSleep,
  parseSleepStages,
  SleepStage,
  sleepMillis,
  sleepMinutesForDay,
  stagesFor,
  type SleepEpisode,
} from '../sleep';

// Cases follow yuriyurin/Fit3-App Fit3SleepTest (GPL-3.0-only). Times are UTC.
const at = (d: number, h: number) => Date.UTC(2026, 9, d, h, 0, 0);
const HOUR = 3_600_000;
const night: SleepEpisode = { id: 'n', startMs: at(2, 23), endMs: at(3, 7), score: null };
const nap: SleepEpisode = { id: 'd', startMs: at(3, 14), endMs: at(3, 15), score: null };
const time = (ms: number) => le32(Math.floor(ms / 1000) - 631_152_000);
const f = (id: number, value: number[]) => [id, ...value];

function stagePacket(): Uint8Array {
  return concat([0x82, 3, 0xe0, 1, 0, 17, 0],
    f(1, time(night.startMs)), f(2, time(night.endMs)), f(3, le32(0)), f(5, time(night.endMs)),
    f(82, le32(SleepStage.deep)), f(85, Array(16).fill(1)), f(151, le32(1)), f(153, le32(1)));
}

describe('sleep stages (type 17) and sleep totals', () => {
  it('parses the fixed eight-field stage layout', () => {
    expect(parseSleepStages(stagePacket())).toEqual([
      { sleepId: '01'.repeat(16), startMs: night.startMs, endMs: night.endMs, kind: SleepStage.deep },
    ]);
  });

  it('rejects truncated and unknown layouts', () => {
    expect(parseSleepStages(stagePacket().slice(0, -1))).toBeNull();
    const unknown = stagePacket();
    unknown[7] = 99;
    expect(parseSleepStages(unknown)).toBeNull();
  });

  it('a night belongs to the day it ends; a nap the same day adds to it', () => {
    const dayStart = at(3, 0);
    expect(sleepMinutesForDay([night, nap], [], dayStart, dayStart + 24 * HOUR)).toBe(540);
    expect(sleepMinutesForDay([night], [], at(4, 0), at(5, 0))).toBeNull();
  });

  it('overlaps and resends do not double count', () => {
    expect(sleepMillis([night, night, { ...night, id: 'other', startMs: night.startMs + 60_000 }], [])).toBe(8 * HOUR);
    const first = mergeSleep({ episodes: [], stages: [] }, { episodes: [], stages: parseSleepStages(stagePacket()) ?? [] }, at(3, 18));
    const second = mergeSleep(first, { episodes: [], stages: parseSleepStages(stagePacket()) ?? [] }, at(3, 18));
    expect(second).toEqual(first);
  });

  it('subtracts awake time only when the stages cover the whole night', () => {
    const awake = { sleepId: 'n', startMs: night.startMs, endMs: night.startMs + HOUR, kind: SleepStage.awake };
    const light = { sleepId: 'n', startMs: awake.endMs, endMs: night.endMs, kind: SleepStage.light };
    expect(completeStages(night, [awake, light])).toBe(true);
    expect(sleepMillis([night], [awake, light])).toBe(7 * HOUR);
    expect(sleepMillis([night], [awake])).toBe(8 * HOUR);
  });

  it('contradictory stages are not complete; stages never leak between episodes', () => {
    const awake = { sleepId: 'n', startMs: night.startMs, endMs: night.endMs, kind: SleepStage.awake };
    expect(completeStages(night, [awake, { ...awake, kind: SleepStage.light }])).toBe(false);
    expect(stagesFor(night, [{ ...awake, sleepId: 'another' }])).toEqual([]);
  });

  it('adjacent awake bins count as one awakening', () => {
    const a = { sleepId: 'n', startMs: night.startMs, endMs: night.startMs + 60_000, kind: SleepStage.awake };
    const b = { ...a, startMs: a.endMs, endMs: a.endMs + 60_000 };
    expect(awakenings(night, [a, b, a])).toBe(1);
  });

  it('drops impossible episodes (future, over 36 h, before 2000)', () => {
    const merged = mergeSleep({ episodes: [], stages: [] }, {
      episodes: [night, { ...night, id: 'future', endMs: at(4, 7) }, { ...night, id: 'long', startMs: at(1, 0) }],
      stages: [],
    }, at(3, 18));
    expect(merged.episodes.map((e) => e.id)).toEqual(['n']);
  });
});
