// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  gps: { mode: 'gas' as string | null, layerId: 'l', weather: {} as object | null },
  updateItem: vi.fn(async () => {}),
}));
vi.mock('../providers/GpsProvider', () => ({ useGpsProvider: () => mocks.gps }));
vi.mock('../providers/GasDetectorProvider', () => ({
  useGasDetector: () => ({
    reading: {
      channels: [
        { id: 1, gas: 'CO', cas: '', unit: 'ppm', value: 1, decimals: 0, state: 0, updatedAt: 0 },
      ],
    },
  }),
}));
vi.mock('../../hooks/useFirecallLayers', () => ({
  useFirecallLayers: () => ({ l: { id: 'l', name: 'L', type: 'layer', dataSchema: [] } }),
}));
vi.mock('../../hooks/useFirecallItemUpdate', () => ({
  default: () => mocks.updateItem,
}));

import RecordingLayerSchemaSync from './RecordingLayerSchemaSync';

function writtenKeys(): string[][] {
  return (mocks.updateItem.mock.calls as unknown as [{ dataSchema: { key: string }[] }][]).map(
    ([layer]) => layer.dataSchema.map((f) => f.key),
  );
}

describe('RecordingLayerSchemaSync', () => {
  beforeEach(() => vi.clearAllMocks());

  it('adds gas and weather fields in one update', () => {
    mocks.gps = { mode: 'gas', layerId: 'l', weather: {} };
    render(<RecordingLayerSchemaSync />);
    expect(writtenKeys()).toHaveLength(1);
    expect(writtenKeys()[0]).toEqual(
      expect.arrayContaining(['co_ppm', 'status', 'wetter_wind']),
    );
  });

  it('adds no gas fields to a Radiacode layer', () => {
    mocks.gps = { mode: 'radiacode', layerId: 'l', weather: {} };
    render(<RecordingLayerSchemaSync />);
    expect(writtenKeys()[0]).toContain('wetter_wind');
    expect(writtenKeys()[0]).not.toContain('co_ppm');
  });

  it('does nothing while nothing is recorded', () => {
    mocks.gps = { mode: null, layerId: 'l', weather: {} };
    render(<RecordingLayerSchemaSync />);
    expect(mocks.updateItem).not.toHaveBeenCalled();
  });
});
