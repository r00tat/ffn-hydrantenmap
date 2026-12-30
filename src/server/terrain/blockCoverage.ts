import {
  blockForPoint,
  blockId,
  parseBlockId,
  type BlockRef,
  type LaeaBounds,
} from '../../common/terrain/grid';
import type { LaeaPoint } from '../../common/terrain/projection';

/**
 * Which blocks an area covers.
 *
 * Everything here errs on the side of **one block too many**: that costs half
 * a megabyte, one too few is a hole in the elevation model that shows up
 * during an operation.
 */

/**
 * All blocks an area touches, from the rings of its polygons.
 *
 * The outline marks every block its segments touch, a scanline through the
 * block centres fills the inside. Checking each block against each ring would
 * take hours for a state with 1.6 million boundary points.
 *
 * The polygons may share edges (municipalities, cadastral districts) but must
 * not overlap: inside is decided by the even-odd rule over **all** rings, where
 * a shared edge counts twice and thereby cancels out.
 */
export function blocksTouchingRings(
  rings: readonly (readonly LaeaPoint[])[],
  sizeM: number
): BlockRef[] {
  const found = new Map<string, BlockRef>();
  const add = (col: number, row: number): void => {
    const block = { e: col * sizeM, n: row * sizeM, sizeM };
    found.set(blockId(block), block);
  };

  /** Eastings at which the outline crosses the centre line of a block row. */
  const crossings = new Map<number, number[]>();

  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const a = ring[i];
      const b = ring[j];
      const nMin = Math.min(a.n, b.n);
      const nMax = Math.max(a.n, b.n);

      // Each piece marks its bounding box, edges included: a point exactly on
      // a block edge touches both blocks. Cut to block length first, or a long
      // diagonal would take in the whole rectangle around it.
      const pieces = Math.max(
        1,
        Math.ceil(Math.hypot(b.e - a.e, b.n - a.n) / sizeM)
      );
      for (let piece = 0; piece < pieces; piece += 1) {
        const from = piece / pieces;
        const to = (piece + 1) / pieces;
        const e0 = a.e + (b.e - a.e) * from;
        const e1 = a.e + (b.e - a.e) * to;
        const n0 = a.n + (b.n - a.n) * from;
        const n1 = a.n + (b.n - a.n) * to;
        const rowEnd = Math.floor(Math.max(n0, n1) / sizeM);
        const colEnd = Math.floor(Math.max(e0, e1) / sizeM);
        for (
          let row = Math.ceil(Math.min(n0, n1) / sizeM) - 1;
          row <= rowEnd;
          row += 1
        ) {
          for (
            let col = Math.ceil(Math.min(e0, e1) / sizeM) - 1;
            col <= colEnd;
            col += 1
          ) {
            add(col, row);
          }
        }
      }

      for (
        let row = Math.floor(nMin / sizeM - 0.5);
        row <= Math.ceil(nMax / sizeM - 0.5);
        row += 1
      ) {
        const centre = (row + 0.5) * sizeM;
        if (a.n > centre === b.n > centre) continue;
        const e = a.e + ((b.e - a.e) * (centre - a.n)) / (b.n - a.n);
        const list = crossings.get(row);
        if (list) list.push(e);
        else crossings.set(row, [e]);
      }
    }
  }

  for (const [row, eastings] of crossings) {
    eastings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < eastings.length; i += 2) {
      const from = Math.ceil(eastings[i] / sizeM - 0.5);
      const to = Math.floor(eastings[i + 1] / sizeM - 0.5);
      for (let col = from; col <= to; col += 1) add(col, row);
    }
  }

  return sortBlocks([...found.values()]);
}

/** South to north, west to east — a stable order for resumable imports. */
export const sortBlocks = (blocks: BlockRef[]): BlockRef[] =>
  blocks.sort((a, b) => a.n - b.n || a.e - b.e);

/** Several block lists as one, without duplicates. */
export function unionBlocks(lists: readonly BlockRef[][]): BlockRef[] {
  const found = new Map<string, BlockRef>();
  for (const list of lists) {
    for (const block of list) found.set(blockId(block), block);
  }
  return sortBlocks([...found.values()]);
}

/** The blocks of a coarser grid that contain these blocks. */
export const parentBlocks = (
  blocks: readonly BlockRef[],
  sizeM: number
): BlockRef[] => unionBlocks([blocks.map((block) => blockForPoint(block, sizeM))]);

/**
 * The candidates whose gap to any of the `home` blocks is at most
 * `distanceM`, including the home blocks among them.
 */
export function blocksWithin(
  home: readonly BlockRef[],
  candidates: readonly BlockRef[],
  distanceM: number
): BlockRef[] {
  if (home.length === 0) return [];
  const { sizeM } = home[0];
  const homeIds = new Set(home.map(blockId));

  const reach = Math.ceil(distanceM / sizeM) + 1;
  const offsets: { de: number; dn: number }[] = [];
  for (let row = -reach; row <= reach; row += 1) {
    for (let col = -reach; col <= reach; col += 1) {
      // Neighbouring blocks share an edge; their gap is zero.
      const gapE = Math.max(0, Math.abs(col) - 1) * sizeM;
      const gapN = Math.max(0, Math.abs(row) - 1) * sizeM;
      if (Math.hypot(gapE, gapN) > distanceM) continue;
      offsets.push({ de: col * sizeM, dn: row * sizeM });
    }
  }
  // Nearest first: most candidates are decided within a few lookups.
  offsets.sort((a, b) => Math.hypot(a.de, a.dn) - Math.hypot(b.de, b.dn));

  return candidates.filter(
    (block) =>
      homeIds.has(blockId(block)) ||
      offsets.some(({ de, dn }) =>
        homeIds.has(blockId({ e: block.e + de, n: block.n + dn, sizeM }))
      )
  );
}

/**
 * The bounding box of blocks given by name.
 *
 * The index has to span what lies in the output directory, not what the
 * current run was asked for: a later run with fewer states would otherwise cut
 * the tiles of the others out of the availability bitmap.
 */
export function blockIdBounds(
  ids: readonly string[],
  sizeM: number
): LaeaBounds | undefined {
  let bounds: LaeaBounds | undefined;
  for (const id of ids) {
    const block = parseBlockId(id);
    if (!block || block.sizeM !== sizeM) continue;
    bounds = {
      eMin: Math.min(bounds?.eMin ?? block.e, block.e),
      eMax: Math.max(bounds?.eMax ?? -Infinity, block.e + sizeM),
      nMin: Math.min(bounds?.nMin ?? block.n, block.n),
      nMax: Math.max(bounds?.nMax ?? -Infinity, block.n + sizeM),
    };
  }
  return bounds;
}
