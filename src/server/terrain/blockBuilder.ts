import {
  blockPixelCenter,
  sourcePixelIndex,
  type BlockRef,
} from '../../common/terrain/grid';
import { readTile, type BigTiffInfo, type FetchRange } from './bigtiff';

/**
 * Blöcke des Höhenmodells aus den internen Kacheln einer BEV-Quelldatei
 * zusammensetzen.
 *
 * `NaN` steht durchgehend für „keine Daten". Der Quellwert −9999 darf nirgends
 * als Höhe weiterlaufen: aus nodata = −9999 m oder 0 m würde im
 * Wasserstandsmodell eine Fläche, für die es überhaupt keine Messung gibt.
 */

/** Alles unterhalb dieser Schwelle ist der nodata-Wert der Quelle (−9999). */
const NODATA_THRESHOLD = -9000;

/** The source pixel centres lie on whole metres, their edges half a metre off. */
const SOURCE_HALF_PIXEL_M = 0.5;

/** Liefert eine interne Quellkachel, oder `undefined`, wenn sie leer ist. */
export type TileReader = (index: number) => Promise<Float32Array | undefined>;

/**
 * Kachelleser mit Gedächtnis.
 *
 * Ein 1-km-Block berührt bis zu 5 × 5 = 25 interne Kacheln, und jede Pixelzeile
 * greift auf mehrere davon zu. Ohne Cache würde derselbe Range-Request
 * tausendfach wiederholt.
 *
 * Gemerkt wird das **Promise**, nicht der Wert: `buildBlock` fordert die
 * Kacheln eines Blocks gleichzeitig an, und zwei gleichzeitige Anfragen auf
 * dieselbe Kachel würden sie sonst beide laden. Ein Fehlschlag fällt aus dem
 * Cache, damit er wiederholbar bleibt.
 *
 * `maxTiles` lets one reader serve many blocks: neighbouring 1 km blocks share
 * the source tiles on their edge, and without sharing more than a third of the
 * transfer would be tiles fetched twice. The least recently used ones go first.
 */
export function memoTileReader(
  info: BigTiffInfo,
  fetchRange: FetchRange,
  maxTiles = Number.POSITIVE_INFINITY
): TileReader {
  const cache = new Map<number, Promise<Float32Array | undefined>>();
  return (index) => {
    let pending = cache.get(index);
    if (!pending) {
      pending = readTile(info, index, fetchRange).catch((err: unknown) => {
        cache.delete(index);
        throw err;
      });
    } else {
      // Re-insert: a `Map` keeps insertion order, which makes it the LRU order.
      cache.delete(index);
    }
    cache.set(index, pending);
    if (cache.size > maxTiles) {
      const [oldest] = cache.keys();
      cache.delete(oldest);
    }
    return pending;
  };
}

export interface BuildBlockOptions {
  block: BlockRef;
  info: BigTiffInfo;
  /** Injiziert, damit die Zuordnung ohne LZW und ohne Netz prüfbar ist. */
  readTileAt: TileReader;
  /**
   * Zielrasterweite in m. `buildBlock` verlangt die der Quelle,
   * `buildResampledBlock` mittelt auf eine gröbere.
   */
  resolutionM: number;
}

/**
 * Ein Block als `Float32Array` in Lesereihenfolge (Zeilen von Nord nach Süd).
 *
 * Gearbeitet wird **kachelweise, nicht pixelweise**: für jede berührte
 * Quellkachel wird ihr Überlappungsrechteck in einem engen Schleifenpaar
 * kopiert. Pixelweise mit einem `await` je Pixel wären es bei 1000 × 1000 px
 * eine Million Unterbrechungspunkte je Block und über 4.000 Blöcke hinweg
 * Milliarden — der Import würde nie fertig.
 */
export async function buildBlock({
  block,
  info,
  readTileAt,
  resolutionM,
}: BuildBlockOptions): Promise<Float32Array> {
  if (resolutionM !== info.pixelSizeM) {
    throw new Error(
      `buildBlock: Zielrasterweite ${resolutionM} m passt nicht zur Quelle ${info.pixelSizeM} m`
    );
  }

  const sizePx = Math.round(block.sizeM / resolutionM);

  // Quellpixelbereich des Blocks, ausgehend von der Mitte seines Pixels (0,0)
  // — der nordwestlichen Pixelmitte, nicht der Blockecke (siehe
  // `pixelInBlock`: das Gitter ist an der Südwestecke ausgerichtet).
  const first = sourcePixelIndex(
    blockPixelCenter(block, 0, 0, resolutionM),
    info
  );
  return readWindow(info, readTileAt, {
    col: first.col,
    row: first.row,
    cols: sizePx,
    rows: sizePx,
  });
}

/** A pixel rectangle of a source raster. */
interface PixelWindow {
  col: number;
  row: number;
  cols: number;
  rows: number;
}

/**
 * A rectangle of the source raster, `NaN` where it has no data or ends.
 *
 * Shared by the 1:1 detail blocks and the resampled overview blocks; both read
 * the same tiled file, only from different images of it.
 */
async function readWindow(
  info: BigTiffInfo,
  readTileAt: TileReader,
  window: PixelWindow
): Promise<Float32Array> {
  const { col: colOffset, row: rowOffset, cols, rows } = window;
  const { tileWidth, tileHeight } = info;
  const out = new Float32Array(cols * rows).fill(Number.NaN);

  const tileFirstCol = Math.floor(colOffset / tileWidth);
  const tileLastCol = Math.floor((colOffset + cols - 1) / tileWidth);
  const tileFirstRow = Math.floor(rowOffset / tileHeight);
  const tileLastRow = Math.floor((rowOffset + rows - 1) / tileHeight);

  const touched: { tileRow: number; tileCol: number }[] = [];
  for (let tileRow = tileFirstRow; tileRow <= tileLastRow; tileRow += 1) {
    if (tileRow < 0 || tileRow >= info.tileRows) continue;
    for (let tileCol = tileFirstCol; tileCol <= tileLastCol; tileCol += 1) {
      if (tileCol < 0 || tileCol >= info.tileCols) continue;
      touched.push({ tileRow, tileCol });
    }
  }

  /**
   * Erst alle Kacheln anfordern, dann kopieren.
   *
   * Eine nach der anderen geladen kostet ein 1-km-Block bis zu 25 Rundreisen
   * hintereinander, und über tausende Blöcke ist das der Import. Wie viele
   * davon wirklich gleichzeitig laufen, entscheidet die Ratenbegrenzung in
   * `bevSource`, nicht diese Schleife.
   */
  const tiles = new Map<number, Float32Array | undefined>();
  await Promise.all(
    touched.map(async ({ tileRow, tileCol }) => {
      const index = tileRow * info.tileCols + tileCol;
      tiles.set(index, await readTileAt(index));
    })
  );

  for (const { tileRow, tileCol } of touched) {
    const tile = tiles.get(tileRow * info.tileCols + tileCol);
    if (!tile) continue;

    // Überlappung von Kachel und Fenster, in globalen Quellpixeln.
    const srcColFrom = Math.max(tileCol * tileWidth, colOffset);
    const srcColTo = Math.min(
      (tileCol + 1) * tileWidth - 1,
      colOffset + cols - 1,
      info.width - 1
    );
    const srcRowFrom = Math.max(tileRow * tileHeight, rowOffset);
    const srcRowTo = Math.min(
      (tileRow + 1) * tileHeight - 1,
      rowOffset + rows - 1,
      info.height - 1
    );

    for (let srcRow = srcRowFrom; srcRow <= srcRowTo; srcRow += 1) {
      const tileRowBase = (srcRow - tileRow * tileHeight) * tileWidth;
      const outRowBase = (srcRow - rowOffset) * cols;
      for (let srcCol = srcColFrom; srcCol <= srcColTo; srcCol += 1) {
        const value = tile[tileRowBase + (srcCol - tileCol * tileWidth)];
        if (value !== undefined && value > NODATA_THRESHOLD) {
          out[outRowBase + (srcCol - colOffset)] = value;
        }
      }
    }
  }

  return out;
}

/** The source pixels a target cell covers along one axis, with their share. */
interface AxisShare {
  first: number;
  weights: number[];
}

/**
 * Shares below this fraction of a source pixel are rounding noise.
 *
 * Without the cut a cell whose edge falls exactly on a source pixel edge would
 * pull in the neighbour with a weight of 1e-12 — and turn nodata when that
 * neighbour is.
 */
const MIN_SHARE = 1e-3;

/**
 * @param startPx western or northern edge of the first target cell, in source
 *   pixels
 * @param stepPx size of a target cell in source pixels
 */
function axisShares(startPx: number, stepPx: number, count: number): AxisShare[] {
  return Array.from({ length: count }, (_, i) => {
    const from = startPx + i * stepPx;
    const to = from + stepPx;
    let first = Math.floor(from);
    if (first + 1 - from < MIN_SHARE) first += 1;
    const weights: number[] = [];
    for (let px = first; px < to - MIN_SHARE; px += 1) {
      weights.push(Math.min(px + 1, to) - Math.max(px, from));
    }
    const sum = weights.reduce((total, weight) => total + weight, 0);
    return { first, weights: weights.map((weight) => weight / sum) };
  });
}

/**
 * An overview block from one of the source file's own overview images.
 *
 * Every target cell is the **area-weighted mean** of the source pixels it
 * covers. The two grids do not nest: the raster origin of the BEV files sits
 * one metre above the block grid, so a 10 m cell starts in the middle of a
 * 2 m source pixel. Picking whole pixels instead would shift the terrain by up
 * to a metre, unnoticed on the map.
 *
 * A cell with **any** missing source pixel is nodata. A mean across the edge
 * of the data would be an invented height, and the water level model would turn
 * it into an invented area.
 */
export async function buildResampledBlock({
  block,
  info,
  readTileAt,
  resolutionM,
}: BuildBlockOptions): Promise<Float32Array> {
  const sizePx = Math.round(block.sizeM / resolutionM);
  const step = resolutionM / info.pixelSizeM;
  // A 10 m cell holds the pixel centres `e … e + 9`. It begins half a metre
  // west of the block edge and ends half a metre below the northern one.
  const west = (block.e - SOURCE_HALF_PIXEL_M - info.originE) / info.pixelSizeM;
  const north =
    (info.originN - (block.n + block.sizeM - SOURCE_HALF_PIXEL_M)) /
    info.pixelSizeM;
  const colShares = axisShares(west, step, sizePx);
  const rowShares = axisShares(north, step, sizePx);

  const col = colShares[0].first;
  const row = rowShares[0].first;
  const lastCol = colShares[sizePx - 1];
  const lastRow = rowShares[sizePx - 1];
  const cols = lastCol.first + lastCol.weights.length - col;
  const rows = lastRow.first + lastRow.weights.length - row;
  const source = await readWindow(info, readTileAt, { col, row, cols, rows });

  const out = new Float32Array(sizePx * sizePx);
  for (let r = 0; r < sizePx; r += 1) {
    const rowShare = rowShares[r];
    for (let c = 0; c < sizePx; c += 1) {
      const colShare = colShares[c];
      // A missing pixel is `NaN` and makes the whole sum `NaN` — intended.
      let sum = 0;
      for (let y = 0; y < rowShare.weights.length; y += 1) {
        const base = (rowShare.first - row + y) * cols + colShare.first - col;
        let line = 0;
        for (let x = 0; x < colShare.weights.length; x += 1) {
          line += source[base + x] * colShare.weights[x];
        }
        sum += line * rowShare.weights[y];
      }
      out[r * sizePx + c] = sum;
    }
  }
  return out;
}
