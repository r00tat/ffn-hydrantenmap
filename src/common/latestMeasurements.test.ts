import { describe, expect, it } from 'vitest';
import type { FirecallItem, FirecallLayer } from '../components/firebase/firestore';
import { latestMeasurements } from './latestMeasurements';

const layers = {
  g1: { id: 'g1', type: 'layer', name: 'Gas', layerType: 'gas' },
  r1: { id: 'r1', type: 'layer', name: 'Strahlung', layerType: 'radiacode' },
} as Record<string, FirecallLayer>;

const point = (id: string, layer: string, minute: number, device?: string): FirecallItem => ({
  id,
  type: 'marker',
  name: id,
  layer,
  datum: `2026-12-30T10:${String(minute).padStart(2, '0')}:00Z`,
  fieldData: { status: 'OK', ...(device && { device }) },
});

describe('latestMeasurements', () => {
  it('returns the newest point per device, newest first', () => {
    const items = [
      point('old', 'g1', 1, 'X-am A'),
      point('new', 'g1', 5, 'X-am A'),
      point('other', 'g1', 7, 'X-am B'),
      point('radiation', 'r1', 9, 'RC'),
    ];
    expect(latestMeasurements(items, layers, 'gas').map((m) => m.id)).toEqual(['other', 'new']);
    expect(latestMeasurements(items, layers, 'radiacode').map((m) => m.id)).toEqual(['radiation']);
  });

  it('skips points without data, time or layer', () => {
    const items: FirecallItem[] = [
      { ...point('manual', 'g1', 1), fieldData: undefined },
      { ...point('undated', 'g1', 1), datum: undefined },
      point('deletedLayer', 'gone', 1),
    ];
    expect(latestMeasurements(items, layers, 'gas')).toEqual([]);
  });
});
