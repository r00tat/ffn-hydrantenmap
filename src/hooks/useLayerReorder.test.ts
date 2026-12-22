import { describe, expect, it, vi } from 'vitest';
import { FirecallLayer } from '../components/firebase/firestore';

vi.mock('./useFirecallItemUpdate', () => ({ default: () => vi.fn() }));

import { reorderedLayers } from './useLayerReorder';

const layer = (id: string, zIndex?: number) =>
  ({ id, name: id, type: 'layer', zIndex }) as FirecallLayer;
const result = (layers: FirecallLayer[]) => layers.map((l) => [l.id, l.zIndex]);

describe('reorderedLayers', () => {
  const layers = [layer('a', 2), layer('b', 1), layer('c', 0)];

  it('moves a layer to the top and returns only what changed', () => {
    expect(result(reorderedLayers(layers, 'b', 'a'))).toEqual([['b', 2], ['a', 1]]);
  });

  it('moves a layer to the bottom', () => {
    expect(result(reorderedLayers(layers, 'a', 'c'))).toEqual([
      ['b', 2], ['c', 1], ['a', 0],
    ]);
  });

  it('renumbers the timestamps new layers start with', () => {
    const fresh = [layer('new', 1_790_000_000_000), layer('old')];
    expect(result(reorderedLayers(fresh, 'old', 'new'))).toEqual([
      ['old', 1], ['new', 0],
    ]);
  });

  it('changes nothing for the same place or an unknown layer', () => {
    expect(reorderedLayers(layers, 'a', 'a')).toEqual([]);
    expect(reorderedLayers(layers, 'a', 'default')).toEqual([]);
  });
});
