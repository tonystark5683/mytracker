import { migrate } from '../store';
import { cleanTiles, DEFAULT_TODAY_TILES, loadTodayTiles, moveTile, nearestCell, saveTodayTiles } from '../today-tiles';
import { nodeDb } from './node-db';

describe('Today tiles (D-109)', () => {
  it('starts with the four original tiles', async () => {
    const db = nodeDb();
    await migrate(db);
    expect(await loadTodayTiles(db)).toEqual(['heart', 'spo2', 'stress', 'calories']);
  });

  it('saves and loads any order and number of tiles', async () => {
    const db = nodeDb();
    await migrate(db);
    await saveTodayTiles(db, ['battery', 'heart', 'distance', 'sleep', 'steps']);
    expect(await loadTodayTiles(db)).toEqual(['battery', 'heart', 'distance', 'sleep', 'steps']);
    await saveTodayTiles(db, []);
    expect(await loadTodayTiles(db)).toEqual([]); // all removed is allowed
  });

  it('drops unknown and repeated ids; bad data falls back to the defaults', () => {
    expect(cleanTiles(['heart', 'nope', 'heart', 'spo2'])).toEqual(['heart', 'spo2']);
    expect(cleanTiles('x')).toEqual(DEFAULT_TODAY_TILES);
    expect(cleanTiles(['weather', 'heart'], ['heart'])).toEqual(['heart']); // weather not available yet
  });

  it('moves a tile to a new place', () => {
    expect(moveTile(['heart', 'spo2', 'stress', 'calories'], 3, 0)).toEqual(['calories', 'heart', 'spo2', 'stress']);
    expect(moveTile(['heart', 'spo2', 'stress'], 0, 2)).toEqual(['spo2', 'stress', 'heart']);
    expect(moveTile(['heart'], 0, 5)).toEqual(['heart']);
  });

  it('finds the cell nearest to where a drag ended', () => {
    const cells = [
      { x: 0, y: 0, w: 100, h: 100 },
      { x: 110, y: 0, w: 100, h: 100 },
      { x: 0, y: 110, w: 100, h: 100 },
    ];
    expect(nearestCell(cells, 150, 40)).toBe(1);
    expect(nearestCell(cells, 30, 190)).toBe(2);
    expect(nearestCell([], 0, 0)).toBe(-1);
  });
});
