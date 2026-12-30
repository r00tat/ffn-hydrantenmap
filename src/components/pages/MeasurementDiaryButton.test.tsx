// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import type { Diary } from '../firebase/firestore';

const mocks = vi.hoisted(() => ({
  firecallId: 'fc1',
  canWrite: true,
  addItem: vi.fn(async () => ({ id: 'new' })),
  addItemTarget: vi.fn(),
  enableTracking: vi.fn(),
  location: undefined as unknown,
}));
vi.mock('../providers/PositionProvider', () => ({
  // The first value is the fire station until there is a fix.
  usePositionContext: () => [
    { lat: 47.9482913, lng: 16.848222 },
    !!mocks.location,
    mocks.location,
    mocks.enableTracking,
    false,
  ],
}));
vi.mock('../firebase/firebase', () => ({
  default: {},
  db: {},
  firestore: {},
}));
vi.mock('firebase/storage', () => ({ getStorage: () => ({}), ref: () => ({}) }));
vi.mock('../../hooks/useFirecall', () => ({
  default: () => undefined,
  useFirecallId: () => mocks.firecallId,
}));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({
  default: () => mocks.canWrite,
}));
vi.mock('../../hooks/useFirecallItemAdd', () => ({
  default: (target?: string) => {
    mocks.addItemTarget(target);
    return mocks.addItem;
  },
}));
vi.mock('./EinsatzTagebuch', () => ({
  useDiaries: () => ({ diaryCounter: 7, loading: false }),
}));
// Server actions reachable from the item dialog.
vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({}));
vi.mock('next-auth', () => ({
  default: () => ({ handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: vi.fn() }),
}));
// Only the diary: the other element classes pull in server actions.
vi.mock('../FirecallItems/elements', async () => {
  const { FirecallDiary } = await import(
    '../FirecallItems/elements/FirecallDiary'
  );
  return {
    getItemInstance: (item: Diary) => new FirecallDiary(item),
    changeItemType: vi.fn(),
  };
});
// What the real item dialog needs around it.
vi.mock('../../hooks/useFirecallLayers', () => ({ useFirecallLayers: () => ({}) }));
vi.mock('../../hooks/useFirebaseCollection', () => ({
  default: () => [],
  useFirebaseCollectionState: () => ({ records: [] }),
}));
vi.mock('../../hooks/useMapEditor', () => ({
  useHistoryPathSegments: () => [],
  useMapEditable: () => true,
}));
vi.mock('../../hooks/useZOrderActions', () => ({ default: () => ({}) }));
vi.mock('../../hooks/useKostenersatzVehicles', () => ({
  useKostenersatzVehicles: () => ({ vehicles: [] }),
}));
vi.mock('../../hooks/copyLayer', () => ({ default: vi.fn() }));
vi.mock('../FirecallItems/FirecallItemTypeSelect', () => ({
  default: () => null,
}));
vi.mock('../FirecallItems/VehicleCrewSection', () => ({ default: () => null }));
vi.mock('../FirecallItems/VehicleUnitSelect', () => ({ default: () => null }));

import MeasurementDiaryButton from './MeasurementDiaryButton';

const entryAt = (at: number, text = 'CO: 12 ppm'): Diary => ({
  type: 'diary',
  art: 'M',
  datum: new Date(at).toISOString(),
  name: 'Gasmessung',
  beschreibung: text,
});
const fix = (lat: number) => ({
  timestamp: Date.now(),
  coords: { latitude: lat, longitude: 16.8, accuracy: 8 },
});
const button = () => screen.getByRole('button', { name: 'Ins Einsatztagebuch' });

describe('MeasurementDiaryButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.firecallId = 'fc1';
    mocks.canWrite = true;
    mocks.location = undefined;
  });

  it('is disabled and says why', () => {
    const { rerender } = renderWithIntl(
      <MeasurementDiaryButton connected buildEntry={() => null} />,
    );
    expect(button()).toBeDisabled();
    expect(button().parentElement).toHaveAttribute(
      'title',
      'Kein aktueller Messwert',
    );

    mocks.canWrite = false;
    rerender(<MeasurementDiaryButton connected buildEntry={entryAt} />);
    expect(button()).toBeDisabled();
    expect(button().parentElement).toHaveAttribute(
      'title',
      'Du kannst diesen Einsatz nur lesen',
    );

    mocks.canWrite = true;
    mocks.firecallId = 'unknown';
    rerender(<MeasurementDiaryButton connected buildEntry={(at) => entryAt(at)} />);
    expect(button()).toBeDisabled();
    expect(button().parentElement).toHaveAttribute(
      'title',
      'Kein Einsatz ausgewählt',
    );
  });

  it('asks for the position only with a connected device', () => {
    const { rerender } = renderWithIntl(
      <MeasurementDiaryButton connected={false} buildEntry={() => null} />,
    );
    expect(mocks.enableTracking).not.toHaveBeenCalled();
    rerender(<MeasurementDiaryButton connected buildEntry={() => null} />);
    expect(mocks.enableTracking).toHaveBeenCalledTimes(1);
  });

  it('works without a position and then saves no coordinates', async () => {
    renderWithIntl(<MeasurementDiaryButton connected buildEntry={entryAt} />);
    fireEvent.click(button());
    expect(
      await screen.findByLabelText('Beschreibung', undefined, {
        timeout: 10_000,
      }),
    ).toHaveValue('CO: 12 ppm');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));
    });
    await waitFor(() => expect(mocks.addItem).toHaveBeenCalledTimes(1));
    const saved = (mocks.addItem.mock.calls as unknown as [Diary][])[0][0];
    expect(saved).not.toHaveProperty('lat');
    expect(saved).not.toHaveProperty('lng');
  }, 15_000);

  it('opens the entry dialog and saves the readings of the tap', async () => {
    mocks.location = fix(47.9);
    const { rerender } = renderWithIntl(
      <MeasurementDiaryButton connected buildEntry={(at) => entryAt(at)} />,
    );
    const text = 'CO: 12 ppm\nStandort: 47.90000, 16.80000 (± 8 m)';
    const before = Date.now();
    fireEvent.click(button());
    const after = Date.now();
    const note = await screen.findByLabelText('Beschreibung', undefined, {
      timeout: 10_000,
    });
    expect(note).toHaveValue(text);

    // New readings, a new position and another current firecall do not change the open entry.
    mocks.firecallId = 'fc2';
    mocks.location = fix(47.5);
    rerender(
      <MeasurementDiaryButton connected buildEntry={(at) => entryAt(at, 'CO: 99 ppm')} />,
    );
    expect(note).toHaveValue(text);

    fireEvent.change(screen.getByLabelText('Bezeichnung'), {
      target: { value: 'Gasmessung Keller' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));
    });
    await waitFor(() => expect(mocks.addItem).toHaveBeenCalledTimes(1));
    const saved = (mocks.addItem.mock.calls as unknown as [Diary][])[0][0];
    expect(saved).toMatchObject({
      type: 'diary',
      art: 'M',
      nummer: 7,
      name: 'Gasmessung Keller',
      beschreibung: text,
      lat: 47.9,
      lng: 16.8,
    });
    const time = Date.parse(saved.datum);
    expect(time).toBeGreaterThanOrEqual(before);
    expect(time).toBeLessThanOrEqual(after);
    expect(mocks.addItemTarget).toHaveBeenLastCalledWith('fc1');
    expect(screen.queryByRole('dialog')).toBeNull();
  }, 15_000);
});
