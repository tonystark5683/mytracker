/** Small byte helpers for the Fit3 protocol. No React, no native code. */

export type Bytes = Uint8Array;

export function hex(b: Bytes): string {
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

export function fromHex(h: string): Bytes {
  const s = h.replace(/\s+/g, '');
  if (s.length % 2 !== 0 || /[^0-9a-f]/i.test(s)) throw new Error(`bad hex: ${h}`);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function concat(...parts: (Bytes | number[])[]): Bytes {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function equal(a: Bytes, b: Bytes): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export const le16 = (v: number): number[] => [v & 0xff, (v >>> 8) & 0xff];
export const le32 = (v: number): number[] => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];

export function readLe16(b: Bytes, o: number): number | null {
  return o >= 0 && o + 2 <= b.length ? b[o] | (b[o + 1] << 8) : null;
}

/** Unsigned 32-bit little-endian. */
export function readLe32(b: Bytes, o: number): number | null {
  return o >= 0 && o + 4 <= b.length ? new DataView(b.buffer, b.byteOffset + o, 4).getUint32(0, true) : null;
}

export function readF32(b: Bytes, o: number): number | null {
  return o >= 0 && o + 4 <= b.length ? new DataView(b.buffer, b.byteOffset + o, 4).getFloat32(0, true) : null;
}

export function utf8(s: string): Bytes {
  return new TextEncoder().encode(s);
}
