// @vitest-environment jsdom
import React from 'react';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FirecallItem } from '../firebase/firestore';
import type { FirecallItemDialogOptions } from '../FirecallItems/FirecallItemDialog';

const addItem = vi.fn();
let dialog: FirecallItemDialogOptions;

vi.mock('leaflet', () => {
  const L = {
    latLng: (lat: number, lng: number) => ({ lat, lng }),
    point: (x: number, y: number) => ({ x, y }),
  };
  return { default: L, ...L };
});
// y grows to the south.
let pixelsPerDegree = 1;
const map = {
  getPane: () => undefined,
  getCenter: () => ({ lat: 100, lng: 50 }),
  latLngToContainerPoint: ({ lat, lng }: { lat: number; lng: number }) => ({
    x: lng * pixelsPerDegree,
    y: -lat * pixelsPerDegree,
  }),
  containerPointToLatLng: ({ x, y }: { x: number; y: number }) => ({
    lat: -y / pixelsPerDegree,
    lng: x / pixelsPerDegree,
  }),
};
vi.mock('react-leaflet', () => ({ useMap: () => map, useMapEvent: vi.fn() }));
vi.mock('../../hooks/useFirecallItemAdd', () => ({ default: () => addItem }));
vi.mock('../FirecallItems/FirecallItemDialog', () => ({
  default: (props: FirecallItemDialogOptions) => {
    dialog = props;
    return null;
  },
}));
vi.mock('../FirecallItems/elements', () => ({ fcItemClasses: {}, getItemInstance: vi.fn() }));
vi.mock('./Leitungen/context', () => ({ useLeitungen: () => ({}) }));
vi.mock('./Drawing/DrawingContext', () => ({ useDrawing: () => ({}) }));
vi.mock('../../hooks/useMapEditor', () => ({
  default: () => ({
    editFirecallItemIsOpen: true,
    setEditFirecallItemIsOpen: vi.fn(),
    setLastSelectedLayer: vi.fn(),
  }),
  useMapEditorCanEdit: () => true,
}));
vi.mock('../hotkeys/HotkeyProvider', () => ({ useHotkey: vi.fn() }));
vi.mock('../hotkeys/MapFocusHandler', () => ({ default: () => null }));
vi.mock('../providers/PositionProvider', () => ({
  usePositionContext: () => [{ lat: 0, lng: 0 }, false, undefined, vi.fn()],
}));
vi.mock('./Wasserstand/wasserstandAnlegen', () => ({}));
vi.mock('../Einsatzorte/useLocationDiary', () => ({ default: () => vi.fn() }));

import AddFirecallItem from './AddFirecallItem';

const vehicles = ['RLF', 'TLF'].map(
  (name) => ({ type: 'vehicle', name, layer: 'l1' }) as FirecallItem,
);
const added = () => addItem.mock.calls.map(([item]) => item);

describe('AddFirecallItem: several vehicles', () => {
  beforeEach(() => {
    addItem.mockReset();
    pixelsPerDegree = 1;
    addItem.mockResolvedValue({ id: 'new-unit' });
  });

  const spacingInMetres = () => (added()[0].lat - added()[1].lat) * 111_320;

  it('keeps them within 10 m of each other when zoomed out', async () => {
    // About zoom level 13: 26 pixels are more than 300 m.
    pixelsPerDegree = 8_700;
    render(<AddFirecallItem />);
    await act(async () => dialog.onCloseMultiple?.(vehicles));
    expect(spacingInMetres()).toBeCloseTo(10, 1);
  });

  it('places them one below the other without overlap when zoomed in', async () => {
    // About zoom level 20.
    pixelsPerDegree = 1_100_000;
    render(<AddFirecallItem />);
    await act(async () => dialog.onCloseMultiple?.(vehicles));
    expect(added().map((i) => i.name)).toEqual(['RLF', 'TLF']);
    expect(added()[0]).toMatchObject({ lat: 100, lng: 50 });
    // More than the height of the vehicle icon (20 px), but not the full 10 m.
    expect((added()[0].lat - added()[1].lat) * pixelsPerDegree).toBeGreaterThan(20);
    expect(spacingInMetres()).toBeLessThan(10);
  });

  it('creates the platoon first and undoes everything in one step', async () => {
    render(<AddFirecallItem />);
    await act(async () => dialog.onCloseMultiple?.(vehicles, { platoonName: 'FW Weiden' }));
    const [unit, ...rest] = added();
    expect(unit).toMatchObject({
      type: 'tacticalUnit', unitType: 'zug', name: 'FW Weiden', layer: 'l1',
    });
    expect(rest.map((i) => i.tacticalUnitId)).toEqual(['new-unit', 'new-unit']);
    expect(new Set(addItem.mock.calls.map(([, group]) => group)).size).toBe(1);
  });

  it('uses the platoon that is already there', async () => {
    const unit = { id: 'z1', type: 'tacticalUnit', unitType: 'zug', name: 'FW Weiden' };
    render(<AddFirecallItem firecallItems={[unit as unknown as FirecallItem]} />);
    await act(async () => dialog.onCloseMultiple?.(vehicles, { platoonName: 'FW Weiden' }));
    expect(added().map((i) => i.tacticalUnitId)).toEqual(['z1', 'z1']);
  });
});
