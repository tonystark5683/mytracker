import { fromHex, hex } from '../bytes';
import { parseTiles, setTilesRequest, tileName, tilesRequest } from '../tiles';

// Tile list layout from yuriyurin/Fit3-App Fit3OrderCodecs.kt (GPL-3.0). The first bytes below are
// the start of a real AZA3 list (no personal data: tile ids and their order only).
const realStart = '0001' + '13' + '0317' + '0201' + '0315' + '0202' + '031c' + '0203' + '0302' + '0204' + '0308' + '0205' + '0306' + '0206' + '0319' + '0207' + '0318' + '0208' + '0301' + '02ff' + '0303' + '02ff';

describe('tiles (service 15)', () => {
  it('reads the shown tiles in order and the hidden ones', () => {
    expect(hex(tilesRequest)).toBe('00');
    expect(parseTiles(fromHex(realStart))).toEqual({ shown: [23, 21, 28, 2, 8, 6, 25, 24], hidden: [1, 3] });
    expect([23, 21, 28, 2].map(tileName)).toEqual(['Activity', 'Exercise', 'Sleep', 'Weather']);
    expect(tileName(99)).toBe('Tile 99');
  });

  it('accepts either header direction and sorts by order', () => {
    expect(parseTiles(fromHex('c0' + '0102' + '0302' + '0202' + '0317' + '0201'))).toEqual({ shown: [23, 2], hidden: [] });
  });

  it('rejects other messages and broken lists', () => {
    expect(parseTiles(fromHex('01'))).toBeNull();
    expect(parseTiles(fromHex('0101' + '01' + '0302' + '0201' + '0303' + '0202'))).toBeNull(); // more items than total
    expect(parseTiles(fromHex('0002' + '0302' + '0901'))).toBeNull(); // unknown field
  });

  it('sets shown tiles 1…n and the rest hidden', () => {
    expect(hex(setTilesRequest({ shown: [2, 25], hidden: [1] }))).toBe('010103' + '0302' + '0201' + '0319' + '0202' + '0301' + '02ff');
  });

  it('refuses more than 8 shown tiles, none, or duplicates', () => {
    expect(() => setTilesRequest({ shown: [1, 2, 3, 4, 5, 6, 7, 8, 9], hidden: [] })).toThrow(RangeError);
    expect(() => setTilesRequest({ shown: [], hidden: [1] })).toThrow(RangeError);
    expect(() => setTilesRequest({ shown: [2, 2], hidden: [] })).toThrow(RangeError);
  });
});
