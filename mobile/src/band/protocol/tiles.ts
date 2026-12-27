/**
 * Tiles: the band's swipe screens (service 15 "widgets", Cycle 8).
 * Layout ported from yuriyurin/Fit3-App Fit3OrderCodecs.kt `Fit3WidgetsCodec` (GPL-3.0-only).
 *
 *   read   phone → 00
 *   list   band  → 00|40|80|c0 01 <total> (03 <tileId> 02 <order>)…   order ff = hidden
 *   set    phone → 01 01 <count> (03 <tileId> 02 <order>)…
 *
 * The band sends its list by itself at every connection. Samsung shows at most 8 tiles.
 */
import { type Bytes, concat } from './bytes';

export const MAX_SHOWN_TILES = 8;
const HIDDEN = 0xff;

export type Tile = { id: number; name: string };
/** The band's tiles: shown ones in order, then hidden ones. */
export type TileLayout = { shown: number[]; hidden: number[] };

/** Names from Fit3-App (translated); unknown ids show as "Tile <id>". */
const NAMES: Record<number, string> = {
  1: 'Alarm',
  2: 'Weather',
  3: 'Calendar',
  4: 'Timer',
  5: 'World clock',
  6: 'Music',
  7: 'Weather forecast',
  8: 'Events',
  9: 'Battery',
  20: 'Steps',
  21: 'Exercise',
  22: 'Stress',
  23: 'Activity',
  24: 'Cycle tracking',
  25: 'Heart rate',
  26: 'Water',
  27: 'Food',
  28: 'Sleep',
  29: 'Health',
  30: 'Blood oxygen',
  31: 'Together',
};

export const tileName = (id: number): string => NAMES[id] ?? `Tile ${id}`;

export const tilesRequest = Uint8Array.of(0x00);

/** The tile list (message id 0, either header direction: AZA3 sends it with a request header). */
export function parseTiles(m: Bytes): TileLayout | null {
  if (m.length < 3 || (m[0] & 0x3f) !== 0) return null;
  let total: number | null = null;
  let pending: number | null = null;
  const items: { id: number; order: number }[] = [];
  for (let i = 1; i + 1 < m.length; i += 2) {
    const [param, value] = [m[i], m[i + 1]];
    if (param === 1) total = value;
    else if (param === 3) pending = value;
    else if (param === 2 && pending !== null) {
      items.push({ id: pending, order: value });
      pending = null;
    } else return null; // unknown field: don't guess
  }
  if (total === null || items.length === 0 || items.length > total) return null;
  const shown = items.filter((t) => t.order !== HIDDEN).sort((a, b) => a.order - b.order).map((t) => t.id);
  const hidden = items.filter((t) => t.order === HIDDEN).map((t) => t.id);
  return { shown, hidden };
}

/** Set the band's tiles: `shown` in order (1…n), every other known tile hidden. */
export function setTilesRequest(layout: TileLayout): Bytes {
  if (layout.shown.length < 1 || layout.shown.length > MAX_SHOWN_TILES) throw new RangeError(`show 1–${MAX_SHOWN_TILES} tiles`);
  const all = [...layout.shown, ...layout.hidden];
  if (new Set(all).size !== all.length || all.some((id) => id < 1 || id > 0xfe)) throw new RangeError('tile ids');
  const pairs = [
    ...layout.shown.map((id, i) => [3, id, 2, i + 1]),
    ...layout.hidden.map((id) => [3, id, 2, HIDDEN]),
  ].flat();
  return concat([0x01, 0x01, all.length], pairs);
}
