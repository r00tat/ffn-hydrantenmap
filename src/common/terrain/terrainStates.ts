/**
 * The states the elevation model can cover.
 *
 * In `common`, because the import selects by these names, the index carries
 * them and the offline package offers them for download.
 *
 * Wien is listed on its own although nobody asked for it: it is an enclave in
 * Niederösterreich and would otherwise be a hole in the map.
 */
export const TERRAIN_STATES = [
  'burgenland',
  'niederoesterreich',
  'wien',
  'steiermark',
] as const;

export type TerrainStateId = (typeof TERRAIN_STATES)[number];

export const isTerrainState = (value: string): value is TerrainStateId =>
  (TERRAIN_STATES as readonly string[]).includes(value);
