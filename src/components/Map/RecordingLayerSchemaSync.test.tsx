// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  gps: { tracks: {} as object, weather: {} as object | null },
  updateItem: vi.fn(async () => {}),
  canEdit: true,
  live: {} as object,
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
  useFirecallLayers: () => ({
    l: { id: 'l', name: 'L', type: 'layer', dataSchema: [] },
    r: { id: 'r', name: 'R', type: 'layer', dataSchema: [] },
  }),
}));
vi.mock('../../hooks/useFirecallItemUpdate', () => ({
  default: () => mocks.updateItem,
}));
vi.mock('../../hooks/useFirecall', () => ({ useFirecallId: () => 'fc1' }));
vi.mock('../../hooks/useMapEditor', () => ({
  useMapEditorCanEdit: () => mocks.canEdit,
}));
vi.mock('../../hooks/cachedDocData', () => ({
  cachedDocData: async () => mocks.live,
}));
vi.mock('../firebase/firebase', () => ({ firestore: {} }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original<typeof import('firebase/firestore')>()),
  doc: vi.fn(),
}));

import RecordingLayerSchemaSync from './RecordingLayerSchemaSync';

function writtenKeys(): string[][] {
  return (mocks.updateItem.mock.calls as unknown as [{ dataSchema: { key: string }[] }][]).map(
    ([layer]) => layer.dataSchema.map((f) => f.key),
  );
}

describe('RecordingLayerSchemaSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.canEdit = true;
    mocks.live = { name: 'L', type: 'layer', dataSchema: [] };
  });
  const show = () => act(async () => void render(<RecordingLayerSchemaSync />));

  it('writes nothing in history mode', async () => {
    mocks.canEdit = false;
    mocks.gps = { tracks: { gas: { layerId: 'l' } }, weather: {} };
    await show();
    expect(mocks.updateItem).not.toHaveBeenCalled();
  });

  it('starts from the live layer, not from the one on the page', async () => {
    mocks.live = {
      name: 'Renamed',
      type: 'layer',
      dataSchema: [{ key: 'own', label: 'Own', unit: '', type: 'text' }],
    };
    mocks.gps = { tracks: { gas: { layerId: 'l' } }, weather: {} };
    await show();
    expect(mocks.updateItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'l', name: 'Renamed' }),
    );
    expect(writtenKeys()[0]).toEqual(expect.arrayContaining(['own', 'co_ppm']));
  });

  it('adds gas and weather fields in one update', async () => {
    mocks.gps = { tracks: { gas: { layerId: 'l' } }, weather: {} };
    await show();
    expect(writtenKeys()).toHaveLength(1);
    expect(writtenKeys()[0]).toEqual(
      expect.arrayContaining(['co_ppm', 'status', 'wetter_wind']),
    );
  });

  it('adds no gas fields to a Radiacode layer', async () => {
    mocks.gps = { tracks: { radiacode: { layerId: 'l' } }, weather: {} };
    await show();
    expect(writtenKeys()[0]).toContain('wetter_wind');
    expect(writtenKeys()[0]).not.toContain('co_ppm');
  });

  it('completes both layers when both devices record', async () => {
    mocks.gps = { tracks: { radiacode: { layerId: 'r' }, gas: { layerId: 'l' } }, weather: {} };
    await show();
    const [radiacode, gas] = writtenKeys();
    expect(radiacode).not.toContain('co_ppm');
    expect(gas).toContain('co_ppm');
  });

  it('does nothing while nothing is recorded', async () => {
    mocks.gps = { tracks: {}, weather: {} };
    await show();
    expect(mocks.updateItem).not.toHaveBeenCalled();
  });
});
