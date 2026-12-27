/**
 * Daily activity goals on the band (health service 10, Cycle 7, D-080).
 * Ported from yuriyurin/Fit3-App Fit3ActivityGoalCodec.kt (GPL-3.0-only): the phone sends a SYNC_DATA
 * (82 05 E0 <seq>) with four goal datasets; the band answers 42|C2 … E0 <seq> 04 02 01 <1 = ok>.
 * The band also reports its goals inside its own SYNC_DATA, which goalObservations() reads.
 */
import { type Bytes, concat, le16, le32, readLe16, readLe32 } from './bytes';

const EPOCH_1990_MS = 631_152_000_000;

export type ActivityGoals = { steps: number; activeMinutes: number; calories: number };

/** Ranges the band accepts (firmware AZA3). */
export const GOAL_LIMITS = {
  steps: [1000, 50_000],
  activeMinutes: [30, 360],
  calories: [100, 5000],
} as const;

/** The band's own defaults, used for calories when the band hasn't told us its value (D-080). */
export const DEFAULT_BAND_CALORIES = 500;

export const GoalType = { steps: 9, calories: 0x7c, activeMinutes: 0x7d, other: 0xa2 } as const;

export function validGoals(g: ActivityGoals): boolean {
  const ok = (v: number, [lo, hi]: readonly [number, number]) => Number.isInteger(v) && v >= lo && v <= hi;
  return ok(g.steps, GOAL_LIMITS.steps) && ok(g.activeMinutes, GOAL_LIMITS.activeMinutes) && ok(g.calories, GOAL_LIMITS.calories);
}

/** UUID text → 16 bytes in the band's order (reversed, like Samsung's add16ByteStringFromStringUUID). */
function uuidBytes(uuid: string): number[] {
  const h = uuid.replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/i.test(h)) throw new RangeError('uuid');
  return Array.from({ length: 16 }, (_, i) => parseInt(h.slice((15 - i) * 2, (15 - i) * 2 + 2), 16));
}

const intField = (tag: number, v: number): number[] => [tag, ...le32(v | 0)];

/**
 * The goals message. `uuid` is a stable id for this phone's goal records; `updatedMs` is when the
 * goals were last changed; `offsetMs` is the phone's UTC offset in milliseconds.
 */
export function goalsRequest(opts: { sequence: number; goals: ActivityGoals; updatedMs: number; offsetMs: number; uuid: string }): Bytes {
  const { sequence, goals, updatedMs, offsetMs, uuid } = opts;
  if (sequence < 1 || sequence > 0xffff) throw new RangeError('sequence');
  if (!validGoals(goals)) throw new RangeError('goals out of range');
  if (offsetMs < -50_400_000 || offsetMs > 50_400_000) throw new RangeError('offset');
  const t = Math.floor((updatedMs - EPOCH_1990_MS) / 1000);
  if (t < 0 || t > 0xffffffff) throw new RangeError('time');
  const id = uuidBytes(uuid);
  const common = (type: number, startTag: number) => [type, 0, 0x75, ...id, 5, ...le32(t), startTag, ...le32(t)];
  return concat(
    [0x82, 5, 0xe0, ...le16(sequence)],
    common(GoalType.steps, 6), intField(0x17, goals.steps), intField(3, offsetMs),
    common(GoalType.calories, 1), intField(3, offsetMs), intField(0x2b, goals.calories),
    common(GoalType.activeMinutes, 1), intField(3, offsetMs), intField(0x2b, goals.activeMinutes),
    common(GoalType.other, 6), intField(3, offsetMs),
    [0x10, 0, 0x11, 0, 0x12, 0],
  );
}

/** true/false = the band accepted/refused goals message `sequence`; null = not that reply. */
export function goalsResult(m: Bytes, sequence: number): boolean | null {
  if (m.length < 9 || m[2] !== 0xe0 || readLe16(m, 3) !== sequence || m[5] !== 4 || m[6] !== 2 || m[7] !== 1) return null;
  const fixed = m[0] === 0x42 && m[1] === 2 && m.length === 9;
  // AZA3's real reply is C2 with count 3, then a 05/<len>/device-info field.
  const variable =
    m[0] === 0xc2 && ((m[1] === 2 && m.length === 9) || (m[1] === 3 && m.length >= 11 && m[9] === 5 && m.length === 11 + m[10]));
  if (!fixed && !variable) return null;
  return m[8] === 1;
}

/** Goals the band reports in a SYNC_DATA message (82|42 <n> E0 <seq> <datasets…>). */
export function goalObservations(m: Bytes): Partial<ActivityGoals> {
  const found: Partial<ActivityGoals> = {};
  if (m.length < 6 || (m[0] !== 0x82 && m[0] !== 0x42) || m[2] !== 0xe0) return found;
  const stepsWidths = new Map([[0x75, 16], [5, 4], [6, 4], [0x17, 4], [3, 4]]);
  const otherWidths = new Map([[0x75, 16], [5, 4], [6, 4], [3, 4], [0x10, 1], [0x11, 1], [0x12, 1]]);
  const valueWidths = new Map([[0x75, 16], [5, 4], [1, 4], [3, 4], [0x2b, 4]]);
  let pos = 5;
  const datasets = Math.max(0, Math.min(m[1], 32) - 1);
  for (let d = 0; d < datasets; d++) {
    if (pos >= m.length) return found;
    const type = m[pos++];
    const widths = type === GoalType.steps ? stepsWidths : type === GoalType.other ? otherWidths : type === GoalType.calories || type === GoalType.activeMinutes ? valueWidths : null;
    if (!widths) return found; // another dataset (steps records etc.): stop, never guess
    let more = 1;
    let guard = 0;
    while (more === 1) {
      if (++guard > 128 || pos >= m.length) return {};
      more = m[pos++];
      if (more > 1) return {};
      const fields = new Map<number, number>();
      for (let f = 0; f < widths.size; f++) {
        const tag = m[pos];
        const width = widths.get(tag);
        if (width === undefined || fields.has(tag) || pos + 1 + width > m.length) return {};
        if (width === 4) fields.set(tag, readLe32(m, pos + 1) ?? 0);
        else fields.set(tag, 0);
        pos += 1 + width;
      }
      const value = fields.get(type === GoalType.steps ? 0x17 : 0x2b);
      if (value === undefined) continue;
      if (type === GoalType.steps && value >= 1000 && value <= 50_000) found.steps = value;
      if (type === GoalType.calories && value >= 100 && value <= 5000) found.calories = value;
      if (type === GoalType.activeMinutes && value >= 30 && value <= 360) found.activeMinutes = value;
    }
  }
  return found;
}
