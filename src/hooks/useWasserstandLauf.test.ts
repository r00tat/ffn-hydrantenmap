// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FloodSummary } from '../common/terrain/terrainTypes';
import type { Wasserstand } from '../components/firebase/firestore';

const mocks = vi.hoisted(() => ({ flood: vi.fn(), update: vi.fn() }));
vi.mock('../common/terrain/terrainClient', () => ({
  terrainClient: () => ({ flood: mocks.flood }),
}));
vi.mock('./useFirecallItemUpdate', () => ({ default: () => mocks.update }));

import { wasserstandSignature } from '../common/terrain/wasserstand';
import useWasserstandLauf from './useWasserstandLauf';

const summary = (
  levelId: FloodSummary['levelId'],
  overrides: Partial<FloodSummary> = {}
): FloodSummary => ({
  levelId,
  resolutionM: levelId === 'detail' ? 1 : 10,
  baender: [],
  toleranzM: 0,
  inselnVerworfen: 0,
  punkte: 0,
  cells: 100,
  areaM2: 10_000,
  maxDepthM: 1,
  longestAxisM: 100,
  truncated: 'none',
  missingBlocks: 0,
  edgeBlocks: 0,
  ...overrides,
});

const item = {
  id: 'w1',
  type: 'wasserstand',
  name: 'Test',
  lat: 47.2,
  lng: 15.6,
  wasserBasisHoehe: 300,
} as Wasserstand;

const answer = (detail: Partial<FloodSummary>, coarse = {}) =>
  mocks.flood.mockImplementation((_seed, _height, level) => ({
    abort: vi.fn(),
    result: Promise.resolve(
      summary(level, level === 'detail' ? detail : coarse)
    ),
  }));

beforeEach(() => vi.clearAllMocks());

const run = async () => {
  const { result } = renderHook(() => useWasserstandLauf());
  await act(() => result.current.start(item, 1, 0));
  return result;
};

const savedLevels = () =>
  mocks.update.mock.calls.map(([saved]) => saved.wasserStufe);

describe('useWasserstandLauf', () => {
  it('replaces the overview result by the detail result', async () => {
    answer({});
    const result = await run();
    expect(savedLevels()).toEqual(['overview', 'detail']);
    expect(result.current.state.detailUnavailable).toBeFalsy();
  });

  it('keeps the overview result where there is no detail level', async () => {
    // Styria with the overview only: the detail run finds no tile at all.
    answer({ cells: 0, areaM2: 0, reason: 'seedOutside' });
    const result = await run();
    expect(savedLevels()).toEqual(['overview']);
    expect(result.current.state).toMatchObject({
      phase: 'done',
      level: 'overview',
      detailUnavailable: true,
      summary: { levelId: 'overview', cells: 100 },
    });
  });

  it('keeps the overview result where the detail level ends inside', async () => {
    answer({ edgeBlocks: 3 });
    await run();
    expect(savedLevels()).toEqual(['overview']);
  });

  it('takes the detail result if the overview ends there as well', async () => {
    answer({ edgeBlocks: 3 }, { edgeBlocks: 1 });
    await run();
    expect(savedLevels()).toEqual(['overview', 'detail']);
  });

  it('does not lose the result on a manual detail run', async () => {
    answer({ reason: 'seedOutside', cells: 0 });
    const { result } = renderHook(() => useWasserstandLauf());
    const draft: Wasserstand = { ...item, wasserZuschlag: 1, wasserRadius: 0 };
    const saved: Wasserstand = {
      ...draft,
      wasserStufe: 'overview',
      wasserRandModell: 0,
      wasserGerechnetFuer: wasserstandSignature(draft, 'overview'),
    };
    await act(() => result.current.refine(saved, 1, 0));
    expect(mocks.update).not.toHaveBeenCalled();
    expect(result.current.state.detailUnavailable).toBe(true);

    // Another water level: the stored overview result does not fit any more.
    await act(() => result.current.refine(saved, 2, 0));
    expect(savedLevels()).toEqual(['overview']);
    expect(mocks.update.mock.calls[0][0].wasserZuschlag).toBe(2);
  });
});
