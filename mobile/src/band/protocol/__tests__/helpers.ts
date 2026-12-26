import { concat, le32 } from '../bytes';

/** Synthetic SYNC_DATA type-7 message in the real layout (no personal data). */
export function stepMessage(sequence: number, records: { start1990s: number; steps: number }[]): Uint8Array {
  const parts: (Uint8Array | number[])[] = [[0x82, 2, 0xe0, sequence & 0xff, sequence >>> 8, 7]];
  records.forEach((r, idx) => {
    parts.push([idx === records.length - 1 ? 0 : 1]);
    for (const field of [5, 1, 2, 3, 16, 17, 18, 19, 20, 21, 22, 23]) {
      parts.push([field]);
      if (field === 23) parts.push([0]);
      else if (field === 1) parts.push(le32(r.start1990s));
      else if (field === 16) parts.push(le32(r.steps));
      else if (field === 21) parts.push(le32(r.steps));
      else if (field === 17 || field === 19) parts.push(new Uint8Array(new Float32Array([r.steps * 0.7]).buffer));
      else if (field === 22) parts.push(le32(60_000));
      else parts.push(le32(0));
    }
  });
  return concat(...parts);
}
