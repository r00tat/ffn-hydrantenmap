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
}));
vi.mock('../firebase/firebase', () => ({
  default: {},
  db: {},
  firestore: {},
}));
vi.mock('firebase/storage', () => ({ getStorage: () => ({}), ref: () => ({}) }));
vi.mock('../../hooks/useFirecall', () => ({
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
vi.mock('../../hooks/useFirebaseCollection', () => ({ default: () => [] }));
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
const button = () => screen.getByRole('button', { name: 'Ins Einsatztagebuch' });

describe('MeasurementDiaryButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.firecallId = 'fc1';
    mocks.canWrite = true;
  });

  it('is disabled and says why', () => {
    const { rerender } = renderWithIntl(
      <MeasurementDiaryButton buildEntry={() => null} />,
    );
    expect(button()).toBeDisabled();
    expect(button().parentElement).toHaveAttribute(
      'title',
      'Kein aktueller Messwert',
    );

    mocks.canWrite = false;
    rerender(<MeasurementDiaryButton buildEntry={entryAt} />);
    expect(button()).toBeDisabled();
    expect(button().parentElement).toHaveAttribute(
      'title',
      'Du kannst diesen Einsatz nur lesen',
    );

    mocks.canWrite = true;
    mocks.firecallId = 'unknown';
    rerender(<MeasurementDiaryButton buildEntry={(at) => entryAt(at)} />);
    expect(button()).toBeDisabled();
    expect(button().parentElement).toHaveAttribute(
      'title',
      'Kein Einsatz ausgewählt',
    );
  });

  it('opens the entry dialog and saves the readings of the tap', async () => {
    const { rerender } = renderWithIntl(
      <MeasurementDiaryButton buildEntry={(at) => entryAt(at)} />,
    );
    const before = Date.now();
    fireEvent.click(button());
    const after = Date.now();
    const note = await screen.findByLabelText('Beschreibung', undefined, {
      timeout: 10_000,
    });
    expect(note).toHaveValue('CO: 12 ppm');

    // New readings and another current firecall do not change the open entry.
    mocks.firecallId = 'fc2';
    rerender(
      <MeasurementDiaryButton buildEntry={(at) => entryAt(at, 'CO: 99 ppm')} />,
    );
    expect(note).toHaveValue('CO: 12 ppm');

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
      beschreibung: 'CO: 12 ppm',
    });
    const time = Date.parse(saved.datum);
    expect(time).toBeGreaterThanOrEqual(before);
    expect(time).toBeLessThanOrEqual(after);
    expect(mocks.addItemTarget).toHaveBeenLastCalledWith('fc1');
    expect(screen.queryByRole('dialog')).toBeNull();
  }, 15_000);
});
