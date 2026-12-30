import { describe, expect, it } from 'vitest';
import { blockId, type BlockRef } from '../../common/terrain/grid';
import {
  blockIdBounds,
  blocksTouchingRings,
  blocksWithin,
  parentBlocks,
  unionBlocks,
} from './blockCoverage';

const block = (col: number, row: number, sizeM = 1000): BlockRef => ({
  e: col * sizeM,
  n: row * sizeM,
  sizeM,
});
const cells = (blocks: BlockRef[]) =>
  blocks.map(({ e, n, sizeM }) => `${e / sizeM},${n / sizeM}`);

const rectangle = (e0: number, n0: number, e1: number, n1: number) => [
  { e: e0, n: n0 },
  { e: e1, n: n0 },
  { e: e1, n: n1 },
  { e: e0, n: n1 },
];

describe('blocksTouchingRings', () => {
  it('takes in blocks that are only grazed', () => {
    expect(
      cells(blocksTouchingRings([rectangle(1100, 1100, 3900, 1900)], 1000))
    ).toEqual(['1,1', '2,1', '3,1']);
  });

  it('fills the inside, which no segment touches', () => {
    const blocks = blocksTouchingRings(
      [rectangle(500, 500, 5500, 5500)],
      1000
    );
    expect(blocks).toHaveLength(36);
    expect(cells(blocks)).toContain('3,3');
  });

  it('leaves the inside of a hole out', () => {
    const blocks = blocksTouchingRings(
      [rectangle(500, 500, 9500, 9500), rectangle(2500, 2500, 6500, 6500)],
      1000
    );
    expect(cells(blocks)).not.toContain('4,4');
    expect(cells(blocks)).toContain('2,4');
    expect(cells(blocks)).toContain('8,4');
  });

  it('has no gap where two polygons share an edge', () => {
    // Two cadastral districts side by side; together 10 × 10 blocks.
    const blocks = blocksTouchingRings(
      [
        rectangle(500, 500, 4500, 9500),
        rectangle(4500, 500, 9500, 9500),
      ],
      1000
    );
    expect(blocks).toHaveLength(100);
  });

  it('covers a slanted outline and its inside', () => {
    const triangle = [
      { e: 500, n: 500 },
      { e: 9500, n: 500 },
      { e: 500, n: 9500 },
    ];
    const found = cells(blocksTouchingRings([triangle], 1000));
    expect(found).toContain('2,2');
    expect(found).toContain('4,4');
    expect(found).not.toContain('9,9');
  });
});

describe('unionBlocks', () => {
  it('drops duplicates and sorts from south to north', () => {
    expect(
      cells(unionBlocks([[block(5, 9), block(1, 1)], [block(1, 1), block(0, 1)]]))
    ).toEqual(['0,1', '1,1', '5,9']);
  });
});

describe('parentBlocks', () => {
  it('lists each coarser block once', () => {
    const parents = parentBlocks([block(1, 1), block(9, 9), block(10, 9)], 10_000);
    expect(parents.map(blockId)).toEqual([
      'CRS3035RES10000mN0E0',
      'CRS3035RES10000mN0E10000',
    ]);
  });
});

describe('blocksWithin', () => {
  const home = [block(0, 0)];
  const row = Array.from({ length: 8 }, (_, col) => block(col, 0));

  it('measures the gap between block edges', () => {
    // Block 1 touches home, block 4 is three kilometres away from it.
    expect(cells(blocksWithin(home, row, 3000))).toEqual([
      '0,0',
      '1,0',
      '2,0',
      '3,0',
      '4,0',
    ]);
  });

  it('measures diagonally as the crow flies', () => {
    // Gap 3 km east and 3 km north: 4.2 km.
    expect(blocksWithin(home, [block(4, 4)], 4000)).toEqual([]);
    expect(blocksWithin(home, [block(4, 4)], 4300)).toHaveLength(1);
  });

  it('yields nothing without a home area', () => {
    expect(blocksWithin([], row, 5000)).toEqual([]);
  });
});

describe('blockIdBounds', () => {
  it('spans the named blocks and ignores foreign sizes', () => {
    expect(
      blockIdBounds(
        [
          blockId(block(2, 3)),
          blockId(block(5, 4)),
          blockId(block(90, 90, 10_000)),
          'no block',
        ],
        1000
      )
    ).toEqual({ eMin: 2000, eMax: 6000, nMin: 3000, nMax: 5000 });
  });

  it('is undefined without any block', () => {
    expect(blockIdBounds([], 1000)).toBeUndefined();
  });
});
