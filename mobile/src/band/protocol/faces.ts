/**
 * Watch faces (service 6, Cycle 7). Only faces already on the band can be chosen over Bluetooth LE;
 * installing new ones needs Bluetooth Classic, which iPhone apps can't use.
 * Ported from GokulArumugam/Fit3Bridge WatchFaceCodec.swift, itself a port of yuriyurin/Fit3-App
 * Fit3SapCodec.kt (both GPL-3.0-only).
 *
 *   all faces   00 → c0 00 <currentWireId> 01 <max> 02 <count> 03 <count> <entries>
 *   installed   01 → 41|c1 03 <count> <entries>
 *   current     02 → 42 04 <id> 1d <style>
 *   select      03 04 <id> 1d <style> → 43 04 <id> 1d <style>
 */
import { type Bytes } from './bytes';

export const allFacesRequest = Uint8Array.of(0x00);
export const installedFacesRequest = Uint8Array.of(0x01);
export const currentFaceRequest = Uint8Array.of(0x02);

export type WatchFace = {
  /** Full id (can be above 255, from a "wf_name-NNNNN" name). */
  id: number;
  /** Low byte the band uses on the wire. */
  wireId: number;
  /** Style ("sampler"). */
  style: number;
  name: string | null;
  current: boolean;
};

export const faceLabel = (f: WatchFace): string =>
  f.name && !f.name.startsWith('wf_name-') ? f.name : `Face ${f.id}`;

export function selectFaceRequest(face: Pick<WatchFace, 'wireId' | 'style'>): Bytes | null {
  if (face.wireId < 1 || face.wireId > 255 || face.style < 0 || face.style > 9) return null;
  return Uint8Array.of(0x03, 0x04, face.wireId, 0x1d, face.style);
}

const LENGTH_FIELDS = new Set([5, 6, 7, 17, 19]);
const VALUE_FIELDS = new Set([4, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 29, 30]);

function parseEntries(m: Bytes, start: number, count: number): WatchFace[] | null {
  if (count > 100) return null;
  let off = start;
  const out: WatchFace[] = [];
  for (let n = 0; n < count; n++) {
    if (off + 2 > m.length || m[off] !== 24) return null;
    const fields = m[off + 1];
    off += 2;
    if (fields < 1 || fields > 32) return null;
    const seen = new Set<number>();
    let id: number | null = null;
    let style: number | null = null;
    let name: string | null = null;
    let current = false;
    for (let f = 0; f < fields; f++) {
      if (off + 2 > m.length) return null;
      const field = m[off];
      const value = m[off + 1];
      off += 2;
      if (seen.has(field)) return null;
      seen.add(field);
      if (LENGTH_FIELDS.has(field)) {
        if (off + value > m.length) return null;
        if (field === 6) {
          const text = new TextDecoder().decode(m.subarray(off, off + value)).replace(/[\0\s]+$/g, '').trim();
          name = text || null;
        }
        off += value;
      } else if (VALUE_FIELDS.has(field)) {
        if (field === 4) id = value;
        if (field === 8 || field === 29) {
          if (style !== null && style !== value) return null;
          style = value;
        }
        if (field === 11) {
          if (value > 1) return null;
          current = value === 1;
        }
      } else return null;
    }
    if (id === null || style === null) return null;
    let fullId = id;
    const match = name ? /^wf_name-(\d{5})$/.exec(name) : null;
    if (match) {
      const full = Number(match[1]);
      if (full < 1 || (full & 255) !== id) return null;
      fullId = full;
    }
    out.push({ id: fullId, wireId: id, style, name, current });
  }
  if (off !== m.length || out.filter((f) => f.current).length > 1) return null;
  return out;
}

/** Faces from an "all faces" or "installed faces" reply; null for anything else. */
export function parseFacesReply(m: Bytes): WatchFace[] | null {
  if (m.length >= 9 && m[0] === 0xc0 && m[1] === 0 && m[3] === 1 && m[5] === 2 && m[7] === 3 && m[6] === m[8]) {
    const max = m[4];
    const count = m[8];
    if (max < 1 || count > max) return null;
    const faces = parseEntries(m, 9, count);
    if (!faces) return null;
    const cur = faces.find((f) => f.current);
    if (faces.length > 0 && (!cur || cur.wireId !== m[2])) return null;
    return faces;
  }
  if (m.length >= 3 && (m[0] & 0x7f) === 0x41 && m[1] === 3) return parseEntries(m, 3, m[2]);
  return null;
}

/** Reply to "current face" (42) or "select face" (43). */
export function parseFaceSelection(m: Bytes): { wireId: number; style: number; changed: boolean } | null {
  if (m.length !== 5 || (m[0] !== 0x42 && m[0] !== 0x43) || m[1] !== 4 || m[3] !== 0x1d) return null;
  return { wireId: m[2], style: m[4], changed: m[0] === 0x43 };
}
