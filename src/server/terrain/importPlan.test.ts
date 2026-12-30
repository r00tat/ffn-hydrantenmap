import { describe, expect, it } from 'vitest';
import type { BlockRef } from '../../common/terrain/grid';
import type { TerrainStateId } from '../../common/terrain/terrainStates';
import { parseImportArgs, selectBlocks } from './importPlan';

describe('parseImportArgs', () => {
  it('builds Burgenland in both levels by default', () => {
    const options = parseImportArgs([]);
    expect(options.states).toEqual(['burgenland']);
    expect(options.detailStates).toEqual(['burgenland']);
    expect(options.detailStripKm).toBe(0);
    expect(options.keepRaw).toBe(false);
  });

  it('selects states and detail separately', () => {
    const options = parseImportArgs([
      '--states',
      'all',
      '--detail-states',
      'burgenland,wien',
      '--detail-strip-km',
      '10',
      '--no-upload',
    ]);
    expect(options.states).toEqual([
      'burgenland',
      'niederoesterreich',
      'wien',
      'steiermark',
    ]);
    expect(options.detailStates).toEqual(['burgenland', 'wien']);
    expect(options.detailStripKm).toBe(10);
    expect(options.upload).toBe(false);
  });

  it.each([
    [['--states', 'tirol'], /unbekanntes Bundesland/],
    [['--states', 'burgenland', '--detail-states', 'wien'], /wien fehlt/],
    [['--detail-strip-km', 'ten'], /keine Zahl/],
    [['--detail-strip-km', '--no-upload'], /Wert fehlt/],
    [['--level', 'fine'], /--level/],
    [['--detail-states', 'none', '--detail-strip-km', '5'], /mindestens ein/],
    [['--foo'], /Unbekannte Option/],
  ])('rejects %j', (argv, message) => {
    expect(() => parseImportArgs(argv)).toThrow(message);
  });
});

describe('selectBlocks', () => {
  const row = (from: number, to: number): BlockRef[] =>
    Array.from({ length: to - from }, (_, i) => ({
      e: (from + i) * 1000,
      n: 0,
      sizeM: 1000,
    }));
  /** Burgenland east of kilometre 25, Niederösterreich west of it. */
  const states = new Map<TerrainStateId, BlockRef[]>([
    ['burgenland', row(25, 40)],
    ['niederoesterreich', row(0, 26)],
  ]);
  const select = (detailStates: TerrainStateId[], detailStripKm = 0) =>
    selectBlocks(states, { detailStates, detailStripKm }, 10_000);

  it('gives detail only to the chosen states', () => {
    const { detail, overview } = select(['burgenland']);
    expect(detail).toEqual(row(25, 40));
    expect(overview.map((block) => block.e)).toEqual([0, 10_000, 20_000, 30_000]);
  });

  it('adds a strip along the border', () => {
    expect(select(['burgenland'], 5).detail).toEqual(row(19, 40));
  });

  it('can do without any detail', () => {
    expect(select([]).detail).toEqual([]);
  });

  it('lists a shared overview block in both states', () => {
    const { regions } = select(['burgenland']);
    expect(
      regions.map(({ id, overview }) => [id, overview.map((block) => block.e)])
    ).toEqual([
      ['burgenland', [20_000, 30_000]],
      ['niederoesterreich', [0, 10_000, 20_000]],
    ]);
  });
});
