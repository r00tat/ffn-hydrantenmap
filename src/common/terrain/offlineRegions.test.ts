import { describe, expect, it } from 'vitest';
import { encodeAvailability } from './availability';
import { offlineSelection, terrainRegions } from './offlineRegions';
import type { TerrainIndex, TerrainRegion } from './terrainIndexTypes';

const region = (
  id: TerrainRegion['id'],
  eMin: number,
  bytes: number
): TerrainRegion => ({
  id,
  bounds: { eMin, eMax: eMin + 20_000, nMin: 2_700_000, nMax: 2_710_000 },
  availability: encodeAvailability(2, 1, () => true),
  bytes,
});

const index = (regions?: TerrainRegion[]) =>
  ({ levels: [{ id: 'overview', blockSizeM: 10_000 }], regions }) as TerrainIndex;

describe('terrainRegions', () => {
  it('lists the blocks of every region by name', () => {
    expect(terrainRegions(index([region('burgenland', 4_800_000, 8)]))).toEqual([
      {
        id: 'burgenland',
        bytes: 8,
        blockIds: [
          'CRS3035RES10000mN2700000E4800000',
          'CRS3035RES10000mN2700000E4810000',
        ],
      },
    ]);
  });

  it('is empty for an index from before the regions', () => {
    expect(terrainRegions(index())).toEqual([]);
  });
});

describe('offlineSelection', () => {
  // The two regions share the block at E 4,810,000.
  const regions = terrainRegions(
    index([
      region('burgenland', 4_800_000, 200),
      region('steiermark', 4_790_000 + 20_000, 200),
    ])
  );

  it('loads only what was chosen', () => {
    expect(offlineSelection(regions, ['burgenland'])).toEqual({
      blockIds: regions[0].blockIds,
      bytes: 200,
    });
    expect(offlineSelection(regions, [])).toEqual({ blockIds: [], bytes: 0 });
  });

  it('counts a block on the border once', () => {
    const { blockIds, bytes } = offlineSelection(regions, [
      'burgenland',
      'steiermark',
    ]);
    expect(blockIds).toHaveLength(3);
    expect(bytes).toBe(300);
  });
});
