import {
  availabilityCell,
  encodeAvailability,
} from '../../common/terrain/availability';
import {
  blockId,
  parseBlockId,
  type BlockRef,
  type LaeaBounds,
} from '../../common/terrain/grid';
import type {
  AdriaOffsetGrid,
  TerrainAvailability,
  TerrainIndex,
  TerrainLevelId,
  TerrainRegion,
} from '../../common/terrain/terrainIndexTypes';
import { TERRAIN_VERSION } from '../../common/terrain/terrainPaths';
import { blockIdBounds } from './blockCoverage';
import {
  blockSizeM,
  LEVEL_SPECS,
  TERRAIN_SOURCE,
  toTerrainLevel,
} from './terrainLevels';

/** The bitmap of the named blocks over `bounds`. */
function availabilityOf(
  bounds: LaeaBounds,
  sizeM: number,
  blockIds: readonly string[]
): TerrainAvailability {
  const cols = (bounds.eMax - bounds.eMin) / sizeM;
  const rows = (bounds.nMax - bounds.nMin) / sizeM;

  const present = new Set<string>();
  for (const id of blockIds) {
    const block = parseBlockId(id);
    // Ein Name, der nicht zu dieser Stufe gehört, wird übergangen statt
    // geraten: im Ausgabeverzeichnis kann nach einem Wechsel der Blockgröße
    // eine Kachel aus einem früheren Lauf liegen.
    if (!block || block.sizeM !== sizeM) continue;
    const cell = availabilityCell({ bounds, blockSizeM: sizeM }, block);
    if (!Number.isInteger(cell.col) || !Number.isInteger(cell.row)) continue;
    if (cell.col < 0 || cell.row < 0 || cell.col >= cols || cell.row >= rows) {
      continue;
    }
    present.add(`${cell.col},${cell.row}`);
  }
  return encodeAvailability(cols, rows, (col, row) =>
    present.has(`${col},${row}`)
  );
}

/**
 * Der Kachel-Index aus dem, was **tatsächlich vorliegt**.
 *
 * Die Blocknamen kommen aus dem Ausgabeverzeichnis des Caches, nicht aus dem,
 * was der laufende Import gerade gebaut hat. Der Unterschied ist keiner von
 * Geschmack — er entscheidet darüber, ob ein Import in Etappen funktioniert:
 *
 * - Ein Lauf mit `--level detail` hätte sonst für die Übersichtsstufe eine
 *   leere Bitmap geschrieben. Die schon hochgeladenen Übersichtskacheln wären
 *   damit für jeden Client verschwunden, obwohl sie im Speicher liegen.
 * - Ein Lauf mit `--level overview` hätte umgekehrt **alle** Kandidaten der
 *   Detailstufe als vorhanden gemeldet, auch die nie gebauten — und jeder
 *   Client hätte sie einzeln als 404 abgeholt, genau das, was die Bitmap
 *   verhindern soll.
 *
 * Aus dem Verzeichnis gelesen ist der Index in jeder Kombination richtig, auch
 * nach einem Abbruch und auch bei einem Lauf mit `--limit`.
 */
export function buildIndex(
  bounds: Record<TerrainLevelId, LaeaBounds>,
  /** Blocknamen je Stufe, wie sie im Cache liegen. */
  blockIds: Record<TerrainLevelId, string[]>,
  adriaOffset: AdriaOffsetGrid,
  produced: string,
  extras: Pick<TerrainIndex, 'adriaOffsetWide' | 'regions'> = {}
): TerrainIndex {
  const levels = LEVEL_SPECS.map((spec) => {
    const levelBounds = bounds[spec.id];
    const size = blockSizeM(spec);
    return toTerrainLevel(
      spec,
      levelBounds,
      availabilityOf(levelBounds, size, blockIds[spec.id])
    );
  });

  return {
    version: TERRAIN_VERSION,
    crs: 'EPSG:3035',
    heightDatum: 'EVRF2000',
    adriaOffset,
    ...extras,
    source: TERRAIN_SOURCE,
    produced,
    levels,
  };
}

/**
 * The regions of the offline package.
 *
 * Only blocks that exist are listed, with the size they really have. Regions
 * of an earlier index that the current run did not select stay: a later run
 * for a single state must not take the others out of the choice.
 */
export function buildRegions(
  selected: readonly { id: TerrainRegion['id']; overview: readonly BlockRef[] }[],
  /** Size in bytes of each overview tile that exists, by block name. */
  tileBytes: ReadonlyMap<string, number>,
  previous: readonly TerrainRegion[] = []
): TerrainRegion[] {
  const regions = new Map(previous.map((region) => [region.id, region]));
  for (const { id, overview } of selected) {
    const blockIds = overview.map(blockId).filter((name) => tileBytes.has(name));
    if (blockIds.length === 0) {
      regions.delete(id);
      continue;
    }
    const bounds = blockIdBounds(blockIds, overview[0].sizeM);
    if (!bounds) continue;
    regions.set(id, {
      id,
      bounds,
      availability: availabilityOf(bounds, overview[0].sizeM, blockIds),
      bytes: blockIds.reduce((sum, name) => sum + (tileBytes.get(name) ?? 0), 0),
    });
  }
  return [...regions.values()];
}
