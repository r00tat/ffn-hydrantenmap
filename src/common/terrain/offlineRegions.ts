import { availableBlocks } from './availability';
import { blockId } from './grid';
import { terrainLevel, type TerrainIndex } from './terrainIndexTypes';
import type { TerrainStateId } from './terrainStates';

/**
 * What of the overview level a device can take offline.
 *
 * By state and not all at once: with the neighbouring states the overview
 * level grows from 42 MB to several hundred, and nobody who prepares for
 * Burgenland should have to download the Hochschwab.
 */
export interface OfflineRegion {
  id: TerrainStateId;
  blockIds: string[];
  bytes: number;
}

export function terrainRegions(index: TerrainIndex): OfflineRegion[] {
  const level = terrainLevel(index, 'overview');
  if (!level || !index.regions) return [];
  return index.regions.map((region) => ({
    id: region.id,
    bytes: region.bytes,
    blockIds: availableBlocks({
      bounds: region.bounds,
      availability: region.availability,
      blockSizeM: level.blockSizeM,
    }).map(blockId),
  }));
}

/** The blocks of the chosen regions, each once, and their approximate size. */
export function offlineSelection(
  regions: readonly OfflineRegion[],
  chosen: readonly TerrainStateId[]
): { blockIds: string[]; bytes: number } {
  const selected = regions.filter((region) => chosen.includes(region.id));
  const blockIds = [...new Set(selected.flatMap((region) => region.blockIds))];
  const listed = selected.reduce((sum, r) => sum + r.blockIds.length, 0);
  const bytes = selected.reduce((sum, r) => sum + r.bytes, 0);
  return {
    blockIds,
    // The index has one sum per region; shared blocks are taken out by share.
    bytes: listed > 0 ? Math.round((bytes * blockIds.length) / listed) : 0,
  };
}
