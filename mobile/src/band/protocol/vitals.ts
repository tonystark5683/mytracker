/**
 * Length-prefixed health records: heart rate (10), sleep episodes (16), stress (19), SpO2 (112).
 * Layout and field widths ported from yuriyurin/Fit3-App Fit3VitalCodec.kt (GPL-3.0-only),
 * see .claude/research/02-fit3-ble-protocol.md "Health record layouts".
 * Strict: an unknown field id or a bad length rejects the whole message (never guess from bytes).
 */
import { type Bytes, hex, readLe32 } from './bytes';

const EPOCH_1990_S = 631_152_000;
const VITAL_TYPES = new Set([10, 16, 19, 112]);

export type VitalSample = {
  type: number;
  startMs: number | null;
  endMs: number | null;
  /** HR bpm, stress 0–100, SpO2 %. Null for sleep. */
  value: number | null;
  min: number | null;
  max: number | null;
  /** Sleep score (type 16 only). */
  score: number | null;
  /** Field 117 as hex: the sleep episode id (16) or a record id (112). */
  uuid: string | null;
};

/** Field width in bytes; -1 = blob with its own LE32 length; 0 = unknown. */
function fieldWidth(type: number, id: number): number {
  if (id === 1 || id === 2 || id === 3 || id === 5 || id === 151 || id === 153) return 4;
  switch (type) {
    case 10:
      return id >= 32 && id <= 35 ? 1 : id === 36 ? -1 : id === 37 ? 2 : 0;
    case 19:
      return id === 96 || id === 102 || id === 103 ? 1 : id === 97 ? 4 : id === 98 ? -1 : 0;
    case 112:
      return id === 117 ? 16 : id >= 169 && id <= 172 ? 1 : id === 173 ? 2 : id === 174 ? 4 : id === 175 ? -1 : 0;
    case 16:
      if (id >= 28 && id <= 37) return 2;
      if (id === 40 || id === 80) return 4;
      if (id === 81 || id === 83 || id === 86) return 1;
      return id === 82 || id === 117 ? 16 : 0;
    default:
      return 0;
  }
}

const VALUE_IDS: Record<number, [number, number, number]> = { 10: [32, 33, 34], 19: [96, 102, 103], 112: [169, 171, 172] };

function parseRecord(type: number, b: Bytes, start: number, end: number): VitalSample | null {
  const fields = new Map<number, Bytes>();
  let o = start;
  while (o < end) {
    const id = b[o++];
    const width = fieldWidth(type, id);
    if (width === 0) return null;
    if (width < 0) {
      const blob = readLe32(b, o);
      if (blob === null || o + 4 > end) return null;
      o += 4;
      if (blob > 65_536 || o + blob > end) return null;
      o += blob;
    } else {
      if (o + width > end) return null;
      fields.set(id, b.subarray(o, o + width));
      o += width;
    }
  }
  const time = (id: number) => {
    const raw = fields.get(id);
    return raw ? ((readLe32(raw, 0) ?? 0) + EPOCH_1990_S) * 1000 : null;
  };
  const byte = (id: number | undefined) => (id !== undefined ? fields.get(id)?.[0] ?? null : null);
  const ids = VALUE_IDS[type];
  const uuid = fields.get(117);
  return {
    type,
    startMs: time(1),
    endMs: time(2),
    value: byte(ids?.[0]),
    min: byte(ids?.[1]),
    max: byte(ids?.[2]),
    score: type === 16 ? byte(83) : null,
    uuid: uuid ? hex(uuid) : null,
  };
}

/** A day has 1,440 minutes; the message length ends the loop first (BUG-014: a 128 cap dropped evening syncs). */
const MAX_RECORDS = 10_000;

/** SYNC_DATA (`82 … E0 <seq> <type>`) of type 10, 16, 19 or 112 → samples, or null if not one / malformed. */
export function parseVitals(message: Bytes): VitalSample[] | null {
  if (message.length < 12 || message[0] !== 0x82 || message[2] !== 0xe0 || !VITAL_TYPES.has(message[5])) return null;
  const type = message[5];
  const out: VitalSample[] = [];
  let o = 6;
  for (let n = 0; n < MAX_RECORDS; n++) {
    if (o + 5 > message.length) return null;
    const more = message[o++];
    if (more > 1) return null;
    const length = readLe32(message, o);
    o += 4;
    if (length === null || length === 0 || length > 65_536 || o + length > message.length) return null;
    const sample = parseRecord(type, message, o, o + length);
    if (!sample) return null;
    out.push(sample);
    o += length;
    if (more === 0) return out;
  }
  return null;
}

/** The time a vital was measured: its end time if it has one, else its start. */
export const measuredAt = (s: VitalSample): number | null => s.endMs ?? s.startMs;
