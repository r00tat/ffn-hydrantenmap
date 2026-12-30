import type { BlockStore } from './blockStore';
import { decodeHeight } from './encoding';
import { blocksForBounds, type LaeaBounds } from './grid';
import { wgs84ToLaea } from './projection';
import {
  TERRAIN_LEVEL_ORDER,
  terrainLevel,
  type TerrainIndex,
  type TerrainLevel,
} from './terrainIndexTypes';
import type { TerrainBoundsLatLng } from './terrainTypes';

/**
 * Das zusammengesetzte Höhengitter über einen Kartenausschnitt.
 *
 * Gemeinsame Grundlage von Höhenlinien und 3D-Mesh. Blockweise gerechnet wäre
 * jede Höhenlinie an jeder Blockgrenze in eine eigene zerlegt, und das Mesh
 * hätte an denselben Kanten eine Naht.
 */

/**
 * Zellbudget je Abfrage.
 *
 * 2,5 Mio. Zellen sind ein Gitter von etwa 1580 × 1580. In der Detailstufe
 * (1 m) deckt das rund 1,6 km ab, in der Übersicht (10 m) rund 16 km. Darüber
 * wird die gröbere Stufe genommen; reicht auch die nicht, gibt es kein
 * Ergebnis, statt den Browser für eine Minute anzuhalten.
 */
export const MAX_CONTOUR_CELLS = 2_500_000;

/**
 * Die LAEA-Hülle eines Lat/Lon-Rechtecks.
 *
 * Neben den vier Ecken werden die Kantenmitten geprüft: LAEA ist nicht
 * achsparallel zu Lat/Lon, die Kanten des Rechtecks wölben sich also nach
 * außen. Nur über die Ecken gerechnet fehlte am Rand ein Streifen.
 */
export function laeaHull(bounds: TerrainBoundsLatLng): LaeaBounds {
  const { south, west, north, east } = bounds;
  const midLat = (south + north) / 2;
  const midLng = (west + east) / 2;
  const samples: [number, number][] = [
    [south, west],
    [south, east],
    [north, west],
    [north, east],
    [south, midLng],
    [north, midLng],
    [midLat, west],
    [midLat, east],
  ];
  const points = samples.map((position) => wgs84ToLaea(position));
  return {
    eMin: Math.min(...points.map((p) => p.e)),
    eMax: Math.max(...points.map((p) => p.e)),
    nMin: Math.min(...points.map((p) => p.n)),
    nMax: Math.max(...points.map((p) => p.n)),
  };
}

/** Zellenzahl, die eine Stufe über diesem Ausschnitt bräuchte. */
const cellCount = (level: TerrainLevel, hull: LaeaBounds): number => {
  const cols =
    Math.floor(hull.eMax / level.resolutionM) -
    Math.ceil(hull.eMin / level.resolutionM) +
    1;
  const rows =
    Math.floor(hull.nMax / level.resolutionM) -
    Math.ceil(hull.nMin / level.resolutionM) +
    1;
  return cols > 0 && rows > 0 ? cols * rows : 0;
};

/** Die feinste Stufe, die noch ins Zellbudget passt. */
export function chooseContourLevel(
  index: TerrainIndex,
  hull: LaeaBounds
): TerrainLevel | undefined {
  for (const id of TERRAIN_LEVEL_ORDER) {
    const level = terrainLevel(index, id);
    if (!level) continue;
    const cells = cellCount(level, hull);
    if (cells > 0 && cells <= MAX_CONTOUR_CELLS) return level;
  }
  return undefined;
}

export interface Mosaic {
  /** Höhen in m, `NaN` für nodata. Zeile 0 ist die nördlichste. */
  values: Float32Array;
  cols: number;
  rows: number;
  /** Globaler Pixelindex der westlichsten Spalte (`e = index * resolutionM`). */
  colMin: number;
  /** Globaler Pixelindex der nördlichsten Zeile. */
  rowMax: number;
  /** The level whose grid the mosaic uses. */
  level: TerrainLevel;
}

export interface BestMosaic extends Mosaic {
  /**
   * The coarsest level any height comes from — what the legend shows.
   *
   * With gaps filled this is **not** `level`: naming the 1 m grid while half
   * of the view comes from 10 m cells would claim an accuracy that is not
   * there.
   */
  source: TerrainLevel;
}

/** Die Blöcke des Ausschnitts in ein durchgehendes Gitter kopieren. */
export async function buildMosaic(
  store: BlockStore,
  level: TerrainLevel,
  hull: LaeaBounds
): Promise<Mosaic | undefined> {
  const res = level.resolutionM;
  const colMin = Math.ceil(hull.eMin / res);
  const colMax = Math.floor(hull.eMax / res);
  const rowMin = Math.ceil(hull.nMin / res);
  const rowMax = Math.floor(hull.nMax / res);
  const cols = colMax - colMin + 1;
  const rows = rowMax - rowMin + 1;
  if (cols <= 0 || rows <= 0) return undefined;

  const values = new Float32Array(cols * rows).fill(Number.NaN);

  // `+ res` beim oberen Rand: `blocksForBounds` schließt die Obergrenze aus,
  // die nördlichste bzw. östlichste Pixelmitte kann aber genau auf einer
  // Blockkante liegen und gehört dann in den nächsten Block.
  const blocks = blocksForBounds(
    {
      eMin: colMin * res,
      eMax: colMax * res + res,
      nMin: rowMin * res,
      nMax: rowMax * res + res,
    },
    level.blockSizeM
  );

  for (const ref of blocks) {
    const block = await store.block(level.id, ref);
    if (!block) continue;

    // Globaler Pixelindex der nordwestlichen Pixelmitte des Blocks.
    const blockColMin = ref.e / res;
    const blockRowMax = (ref.n + ref.sizeM - res) / res;

    const colOffset = blockColMin - colMin;
    const rowOffset = rowMax - blockRowMax;

    const cStart = Math.max(0, -colOffset);
    const cEnd = Math.min(block.sizePx - 1, cols - 1 - colOffset);
    const rStart = Math.max(0, -rowOffset);
    const rEnd = Math.min(block.sizePx - 1, rows - 1 - rowOffset);

    for (let r = rStart; r <= rEnd; r += 1) {
      const target = (rowOffset + r) * cols + colOffset;
      const source = r * block.sizePx;
      for (let c = cStart; c <= cEnd; c += 1) {
        const height = decodeHeight(block.heights[source + c], level);
        values[target + c] = height === undefined ? Number.NaN : height;
      }
    }
  }

  return { values, cols, rows, colMin, rowMax, level };
}

/**
 * Bilineare Höhe an einem LAEA-Punkt.
 *
 * Fehlt einer der vier Nachbarn, ist das Ergebnis `NaN`. Aus drei Werten
 * interpoliert wäre es eine erfundene Höhe, und die ist von einer echten nicht
 * zu unterscheiden.
 */
export function sampleMosaic(mosaic: Mosaic, e: number, n: number): number {
  const res = mosaic.level.resolutionM;
  const fcol = e / res - mosaic.colMin;
  const frow = mosaic.rowMax - n / res;
  const c0 = Math.floor(fcol);
  const r0 = Math.floor(frow);
  if (c0 < 0 || r0 < 0 || c0 + 1 >= mosaic.cols || r0 + 1 >= mosaic.rows) {
    return Number.NaN;
  }
  const tc = fcol - c0;
  const tr = frow - r0;
  const v00 = mosaic.values[r0 * mosaic.cols + c0];
  const v01 = mosaic.values[r0 * mosaic.cols + c0 + 1];
  const v10 = mosaic.values[(r0 + 1) * mosaic.cols + c0];
  const v11 = mosaic.values[(r0 + 1) * mosaic.cols + c0 + 1];
  if (
    Number.isNaN(v00) ||
    Number.isNaN(v01) ||
    Number.isNaN(v10) ||
    Number.isNaN(v11)
  ) {
    return Number.NaN;
  }
  return (
    v00 * (1 - tc) * (1 - tr) +
    v01 * tc * (1 - tr) +
    v10 * (1 - tc) * tr +
    v11 * tc * tr
  );
}

/** Whether the index lists at least one block of this level in the area. */
const coversAny = (
  store: BlockStore,
  level: TerrainLevel,
  hull: LaeaBounds
): boolean =>
  blocksForBounds(hull, level.blockSizeM).some((block) =>
    store.available(level, block)
  );

/**
 * The mosaic of the finest level that fits, with its gaps filled from the
 * next coarser one.
 *
 * The 1 m level does not cover everything the 10 m level does. Without this,
 * a view in a state that only has the overview would be empty as soon as it is
 * small enough for the detail level, and a view across the border half empty.
 * The same goes for detail tiles that cannot be loaded offline.
 */
export async function buildBestMosaic(
  store: BlockStore,
  index: TerrainIndex,
  hull: LaeaBounds
): Promise<BestMosaic | undefined> {
  const finest = chooseContourLevel(index, hull);
  if (!finest) return undefined;

  const candidates = TERRAIN_LEVEL_ORDER.slice(
    TERRAIN_LEVEL_ORDER.indexOf(finest.id)
  )
    .map((id) => terrainLevel(index, id))
    .filter((level) => level !== undefined)
    .filter((level) => coversAny(store, level, hull));

  let best: BestMosaic | undefined;
  for (const level of candidates) {
    if (!best) {
      const mosaic = await buildMosaic(store, level, hull);
      if (!mosaic) continue;
      // None of its tiles could be loaded: use the coarser grid itself instead
      // of stretching it over a thousand times as many cells.
      const empty = mosaic.values.every((value) => Number.isNaN(value));
      if (!empty || level === candidates[candidates.length - 1]) {
        best = { ...mosaic, source: level };
      }
      continue;
    }
    if (!best.values.some((value) => Number.isNaN(value))) break;

    // One cell more on each side, so the outermost cells find all four
    // neighbours to interpolate between.
    const margin = level.resolutionM;
    const coarse = await buildMosaic(store, level, {
      eMin: hull.eMin - margin,
      eMax: hull.eMax + margin,
      nMin: hull.nMin - margin,
      nMax: hull.nMax + margin,
    });
    if (coarse && fillGaps(best, coarse)) best.source = level;
  }
  return best;
}

/** Fills missing cells from a coarser mosaic; true if there was any height. */
function fillGaps(target: Mosaic, coarse: Mosaic): boolean {
  const res = target.level.resolutionM;
  let filled = false;
  for (let row = 0; row < target.rows; row += 1) {
    const n = (target.rowMax - row) * res;
    for (let col = 0; col < target.cols; col += 1) {
      const at = row * target.cols + col;
      if (!Number.isNaN(target.values[at])) continue;
      const height = sampleMosaic(coarse, (target.colMin + col) * res, n);
      if (Number.isNaN(height)) continue;
      target.values[at] = height;
      filled = true;
    }
  }
  return filled;
}
