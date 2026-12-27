import { concat, le32 } from '../bytes';
import { parseVitals } from '../vitals';

// Vectors follow yuriyurin/Fit3-App Fit3VitalCodecTest (GPL-3.0-only): built the same way, no personal data.
const now = Date.UTC(2026, 8, 27, 8, 0, 0);
const time = (ms: number) => le32(Math.floor(ms / 1000) - 631_152_000);
const field = (id: number, value: number[]) => [id, ...value];

/** SYNC_DATA with one length-prefixed record, then trailing bytes like the real band. */
function packet(type: number, ...fields: number[][]): Uint8Array {
  const record = fields.flat();
  return concat([0x82, 3, 0xe0, 1, 0, type, 0], le32(record.length), record, [5, 0]);
}

describe('parseVitals (types 10, 16, 19, 112)', () => {
  it('heart rate: one-byte value, min, max; measured at the end time', () => {
    const r = parseVitals(packet(10, field(1, time(now - 120_000)), field(2, time(now - 60_000)),
      field(32, [75]), field(33, [60]), field(34, [90])));
    expect(r).toEqual([{ type: 10, startMs: now - 120_000, endMs: now - 60_000, value: 75, min: 60, max: 90, score: null, uuid: null }]);
  });

  it('stress and SpO2 use one-byte measurements; SpO2 id 170 is read but not used', () => {
    const stress = parseVitals(packet(19, field(1, time(now - 60_000)), field(96, [42]), field(102, [20]), field(103, [70])));
    expect(stress?.[0]).toMatchObject({ type: 19, value: 42, min: 20, max: 70, endMs: null });
    const spo2 = parseVitals(packet(112, field(1, time(now - 30_000)), field(169, [97]), field(170, [78])));
    expect(spo2?.[0]).toMatchObject({ type: 112, value: 97, min: null, max: null });
  });

  it('sleep episode: start, end, score and its UUID', () => {
    const end = now - 60_000;
    const start = end - 440 * 60_000;
    const r = parseVitals(packet(16, field(1, time(start)), field(2, time(end)), field(83, [82]), field(117, Array(16).fill(0xab))));
    expect(r?.[0]).toMatchObject({ type: 16, startMs: start, endMs: end, score: 82, uuid: 'ab'.repeat(16) });
  });

  it('skips blob fields by their length (HR minute bins, id 36)', () => {
    const r = parseVitals(packet(10, field(1, time(now)), [36, ...le32(3), 9, 9, 9], field(32, [70])));
    expect(r?.[0]).toMatchObject({ value: 70 });
  });

  it('keeps every record in a batch', () => {
    const a = [...field(1, time(now - 120_000)), ...field(32, [70])];
    const b = [...field(1, time(now - 60_000)), ...field(32, [72])];
    const bytes = concat([0x82, 3, 0xe0, 1, 0, 10, 1], le32(a.length), a, [0], le32(b.length), b);
    expect(parseVitals(bytes)?.map((s) => s.value)).toEqual([70, 72]);
  });

  it('rejects a record longer than the packet, and unknown field ids', () => {
    const long = packet(112, field(1, time(now)), field(169, [98]));
    long[7] = 0x7f;
    expect(parseVitals(long)).toBeNull();
    expect(parseVitals(packet(10, field(1, time(now)), field(99, [1])))).toBeNull();
  });

  it('parses a whole day of heart-rate records in one message (BUG-014: 128-record cap)', () => {
    const parts: (number[] | Uint8Array)[] = [[0x82, 3, 0xe0, 1, 0, 10]];
    for (let m = 0; m < 1440; m++) {
      const record = [...field(1, time(now + m * 60_000)), ...field(2, time(now + m * 60_000))].flat();
      parts.push([m === 1439 ? 0 : 1], le32(record.length), record);
    }
    const r = parseVitals(concat(...parts));
    expect(r).not.toBeNull();
    expect(r!.length).toBe(1440);
  });

  it('ignores other data types', () => {
    expect(parseVitals(packet(7, field(1, time(now))))).toBeNull();
  });
});
