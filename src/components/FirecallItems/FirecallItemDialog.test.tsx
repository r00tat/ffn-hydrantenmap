// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';
import { FirecallItem } from '../firebase/firestore';

vi.mock('../firebase/firebase', () => ({ firestore: {}, default: {} }));
vi.mock('../../lib/firestoreClient', () => ({ setDocLocal: vi.fn() }));
vi.mock('../../hooks/copyLayer', () => ({ default: vi.fn() }));
vi.mock('../../hooks/useFirecall', () => ({
  default: () => ({ id: 'fc1' }),
  useFirecallId: () => 'fc1',
}));
vi.mock('../../hooks/useFirebaseCollection', () => ({ default: () => [] }));
vi.mock('../firebase/firestoreHooks', () => ({ useFirecallItems: () => [] }));
vi.mock('../../hooks/useFirecallLayers', () => ({ useFirecallLayers: () => ({}) }));
vi.mock('../../hooks/useMapEditor', () => ({
  default: () => ({}),
  useHistoryPathSegments: () => [],
}));
vi.mock('../../hooks/useZOrderActions', () => ({ default: () => ({}) }));
vi.mock('../../hooks/useKostenersatzVehicles', () => ({
  useKostenersatzVehicles: () => ({ vehicles: [], vehiclesById: new Map() }),
}));
vi.mock('../providers/SnackbarProvider', () => ({ useSnackbar: () => vi.fn() }));
vi.mock('../inputs/FileUploader', () => ({ default: () => null }));
vi.mock('../inputs/AttachmentGallery', () => ({ default: () => null }));
vi.mock('../inputs/DownloadAllButton', () => ({ default: () => null }));
vi.mock('../pages/DiaryContactField', () => ({ default: () => null }));
vi.mock('./elements', async () => {
  const { FirecallVehicle } = await import('./elements/FirecallVehicle');
  return {
    changeItemType: vi.fn(),
    getItemInstance: (item: FirecallItem) => new FirecallVehicle(item as never),
  };
});
vi.mock('./elements/icons', () => ({ icons: {}, leafletIcon: vi.fn() }));
vi.mock('./FirecallItemTypeSelect', () => ({ default: () => null }));
vi.mock('./VehicleCrewPopup', () => ({ default: () => null }));
vi.mock('./RestoreItemButton', () => ({ default: () => null }));
vi.mock('./elements/marker/FirecallItemDefault', () => ({ FirecallItemMarkerDefault: () => null }));
vi.mock('./VehicleCrewSection', () => ({ default: () => null }));
vi.mock('./VehicleUnitSelect', () => ({ default: () => null }));
vi.mock('./VehicleQuickAddChips', () => ({ default: () => null }));
vi.mock('./DataSchemaEditor', () => ({ default: () => null }));
vi.mock('./HeatmapSettings', () => ({ default: () => null }));

import FirecallItemDialog from './FirecallItemDialog';

describe('FirecallItemDialog: several vehicles at once', () => {
  const onClose = vi.fn();
  const onCloseMultiple = vi.fn();

  beforeEach(() => {
    onClose.mockReset();
    onCloseMultiple.mockReset();
  });

  const type = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  const renderDialog = (item?: Partial<FirecallItem>) =>
    render(
      <FirecallItemDialog
        type="vehicle"
        item={item as FirecallItem}
        onClose={onClose}
        onCloseMultiple={onCloseMultiple}
      />,
    );

  it('splits a comma separated name into vehicles of the same brigade', () => {
    renderDialog({ type: 'vehicle', layer: 'l1' });
    type(/^Besatzung/, '8');
    type(/^Bezeichnung/, 'RLF, TLF, MTF');
    type(/^Feuerwehr/, 'Weiden am See');
    expect(screen.getByLabelText(/^Besatzung/)).toBeDisabled();
    expect(screen.getByLabelText(/^ATS/)).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: '3 Fahrzeuge hinzufügen' }));

    expect(onClose).not.toHaveBeenCalled();
    const [items, options] = onCloseMultiple.mock.calls[0];
    expect(items.map((i: FirecallItem) => i.name)).toEqual(['RLF', 'TLF', 'MTF']);
    for (const item of items) {
      expect(item).toMatchObject({ type: 'vehicle', fw: 'Weiden am See', layer: 'l1' });
      expect(item.besatzung).toBeUndefined();
      // The map chooses the position unless one was typed.
      expect(item).not.toHaveProperty('lat');
    }
    expect(options).toEqual({ platoonName: undefined });
  });

  it('splits on Enter as well', () => {
    renderDialog();
    type(/^Bezeichnung/, 'RLF, TLF');
    fireEvent.keyDown(screen.getByLabelText(/^Bezeichnung/), { key: 'Enter' });
    expect(onCloseMultiple).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks for a platoon of the brigade', () => {
    renderDialog();
    type(/^Bezeichnung/, 'RLF, TLF');
    const option = screen.getByRole('checkbox', { name: /^Als Zug/ });
    expect(option).toBeDisabled();
    // Directly below the brigade, before the crew.
    const follows = (a: Element, b: Element) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(screen.getByLabelText(/^Feuerwehr/), option)).toBe(true);
    expect(follows(option, screen.getByLabelText(/^Besatzung/))).toBe(true);
    type(/^Feuerwehr/, 'Weiden am See');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Als Zug „FW Weiden am See“' }));
    fireEvent.click(screen.getByRole('button', { name: '2 Fahrzeuge hinzufügen' }));
    expect(onCloseMultiple.mock.calls[0][1]).toEqual({ platoonName: 'FW Weiden am See' });
  });

  it('suggests localities as brigade, and Enter picks one without saving', () => {
    renderDialog();
    const fw = screen.getByRole('combobox', { name: 'Feuerwehr' });
    fireEvent.change(fw, { target: { value: 'Weiden am' } });
    expect(screen.getByRole('option', { name: 'Weiden am See' })).toBeInTheDocument();
    fireEvent.keyDown(fw, { key: 'ArrowDown' });
    fireEvent.keyDown(fw, { key: 'Enter' });
    expect(fw).toHaveValue('Weiden am See');
    expect(onClose).not.toHaveBeenCalled();
    expect(onCloseMultiple).not.toHaveBeenCalled();
  });

  it('keeps an existing vehicle with a comma in its name as one', async () => {
    renderDialog({ id: 'v1', type: 'vehicle', name: 'RLF, TLF' });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onClose.mock.calls[0][0].name).toBe('RLF, TLF');
    expect(onCloseMultiple).not.toHaveBeenCalled();
  });
});
