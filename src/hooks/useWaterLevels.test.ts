// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PegelstandData } from '../components/Map/layers/PegelstandAction';

const mocks = vi.hoisted(() => {
  const pegelstaende = vi.fn();
  return { source: { pegelstaende }, pegelstaende, positions: [] as unknown[] };
});
vi.mock('../components/Map/layers/LayerDataSource', () => ({
  useLayerDataSource: () => mocks.source,
}));
vi.mock('./useFirebaseCollection', () => ({ default: () => mocks.positions }));

import useWaterLevels, {
  placeWaterLevels,
  waterLevelDetailUrl,
  type PegelstandStation,
} from './useWaterLevels';

const entry = (slug: string, more: Partial<PegelstandData> = {}) =>
  ({ slug, name: slug, source: 'bgld', detailUrl: `/${slug}`, ...more }) as PegelstandData;
const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  mocks.pegelstaende.mockReset().mockResolvedValue([entry('a', { source: 'noe', lat: 48, lng: 16 })]);
});
afterEach(() => vi.useRealTimers());

describe('placeWaterLevels', () => {
  it('takes the position of the entry or of the maintained station', () => {
    const placed = placeWaterLevels(
      [entry('own', { source: 'noe', lat: 48, lng: 16 }), entry('station'), entry('unknown')],
      [{ id: 'station', lat: 47.9, lng: 16.8 } as PegelstandStation],
    );
    expect(placed.map((s) => [s.slug, s.lat])).toEqual([
      ['own', 48],
      ['station', 47.9],
    ]);
  });

  it('links to the portal of the state', () => {
    expect(waterLevelDetailUrl(entry('a'))).toBe('https://wasser.bgld.gv.at/a');
    expect(waterLevelDetailUrl(entry('a', { source: 'noe', detailUrl: 'https://x' }))).toBe('https://x');
  });
});

describe('useWaterLevels', () => {
  it('keeps refreshing and keeps the last values after an error', async () => {
    const { result } = renderHook(() => useWaterLevels());
    expect(result.current.status).toBe('loading');
    await flush();
    expect(result.current).toMatchObject({ status: 'ready', stations: [{ slug: 'a' }] });
    mocks.pegelstaende.mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await flush(5 * 60 * 1000);
    expect(mocks.pegelstaende).toHaveBeenCalledTimes(2);
    expect(result.current).toMatchObject({ status: 'failed', stations: [{ slug: 'a' }] });
  });

  it('loads nothing while disabled and not again when switched back on', async () => {
    const { rerender } = renderHook(({ on }) => useWaterLevels(on), { initialProps: { on: false } });
    await flush();
    expect(mocks.pegelstaende).not.toHaveBeenCalled();
    rerender({ on: true });
    await flush();
    rerender({ on: false });
    rerender({ on: true });
    await flush();
    expect(mocks.pegelstaende).toHaveBeenCalledTimes(1);
  });
});
