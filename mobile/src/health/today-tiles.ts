/**
 * Which tiles the Today screen shows, in which order (Cycle 8, D-109). Stored on the phone in the
 * settings table as a JSON list of tile ids. Pure helpers + storage; the screen draws the tiles.
 */
import { getSetting, type HealthDb, setSetting } from './store';

export const TODAY_TILES = [
  'heart',
  'spo2',
  'stress',
  'calories',
  'restingHr',
  'distance',
  'battery',
  'steps',
  'activeMinutes',
  'sleep',
  'weather',
] as const;
export type TodayTileId = (typeof TODAY_TILES)[number];

/** Names for the add list and VoiceOver. */
export const TODAY_TILE_NAMES: Record<TodayTileId, string> = {
  heart: 'Heart',
  spo2: 'Blood oxygen',
  stress: 'Stress',
  calories: 'Calories',
  restingHr: 'Resting heart rate',
  distance: 'Distance',
  battery: 'Band battery',
  steps: 'Steps',
  activeMinutes: 'Active minutes',
  sleep: 'Sleep',
  weather: 'Weather',
};

/** The four tiles Today had before tiles became editable. */
export const DEFAULT_TODAY_TILES: TodayTileId[] = ['heart', 'spo2', 'stress', 'calories'];

const KEY = 'today.tiles';
const isTile = (v: unknown): v is TodayTileId => typeof v === 'string' && (TODAY_TILES as readonly string[]).includes(v);

/** Known ids only, no repeats; falls back to the defaults if nothing usable is left. */
export function cleanTiles(value: unknown, available: readonly TodayTileId[] = TODAY_TILES): TodayTileId[] {
  if (!Array.isArray(value)) return [...DEFAULT_TODAY_TILES];
  const out: TodayTileId[] = [];
  for (const v of value) if (isTile(v) && available.includes(v) && !out.includes(v)) out.push(v);
  return out;
}

/** Move the tile at `from` to position `to` (both inside the list). */
export function moveTile(list: TodayTileId[], from: number, to: number): TodayTileId[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [tile] = next.splice(from, 1);
  next.splice(to, 0, tile);
  return next;
}

/** Index of the cell whose centre is closest to (x, y); -1 without cells. Used when a drag ends. */
export function nearestCell(cells: { x: number; y: number; w: number; h: number }[], x: number, y: number): number {
  'worklet';
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const dx = c.x + c.w / 2 - x;
    const dy = c.y + c.h / 2 - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export async function loadTodayTiles(db: HealthDb): Promise<TodayTileId[]> {
  const raw = await getSetting(db, KEY);
  if (raw === null) return [...DEFAULT_TODAY_TILES];
  try {
    return cleanTiles(JSON.parse(raw));
  } catch {
    return [...DEFAULT_TODAY_TILES];
  }
}

export async function saveTodayTiles(db: HealthDb, tiles: TodayTileId[]): Promise<void> {
  await setSetting(db, KEY, JSON.stringify(cleanTiles(tiles)));
}
