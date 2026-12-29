// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gruppiereTrupps } from '../../common/atemschutz';
import { renderWithIntl } from '../../test-utils/intlRender';

const actions = {
  actorNow: () => ({ userId: 'uid-1', now: '2026-12-29T10:00:00.000Z' }),
  planeWarnung: vi.fn(),
  anlegen: vi.fn(),
  einsatzauftrag: vi.fn(),
};
const empty: never[] = [];
const teams = { trupps: gruppiereTrupps([]), fromCache: false, truppsSettled: true };
const devices = { flaschen: empty, activeGeraete: empty, feuerwehren: ['Musterdorf', 'Beispielstadt'] };
const vehicles = { vehicles: empty, tacticalUnits: empty };
const fleet = new Set();
const pending = new Set();
const registerMessaging = vi.fn(async () => undefined);

vi.mock('./useTruppActions', () => ({ default: () => actions, ignoreTransition: () => undefined }));
vi.mock('./useTruppTagebuch', () => ({ default: () => vi.fn() }));
vi.mock('./atemschutzStore', () => ({}));
vi.mock('./useUeberwachungHinweise', () => ({ default: () => undefined }));
vi.mock('./useReplanWarningsOnReconnect', () => ({ default: () => undefined }));
vi.mock('./ExactAlarmHint', () => ({ default: () => null }));
vi.mock('../Map/AiAssistantButton', () => ({ default: () => null }));
vi.mock('../site/OfflineListHint', () => ({ default: () => null }));
vi.mock('../firebase/firestoreHooks', () => ({ useFirecallItems: () => empty }));
vi.mock('../firebase/firestore', () => ({ FIRECALL_COLLECTION_ID: 'call' }));
vi.mock('../firebase/messaging', () => ({ requestPermission: vi.fn() }));
vi.mock('../../hooks/useFeature', () => ({ useFirecallFeature: () => true }));
vi.mock('../../hooks/useFirecall', () => ({
  default: () => ({ id: 'call1', name: 'Übung', group: 'g1' }),
  useFirecallId: () => 'call1',
}));
vi.mock('../../hooks/useFirecallWriteAccess', () => ({ default: () => true }));
vi.mock('../../hooks/useOwnFleet', () => ({ default: () => fleet }));
vi.mock('../../hooks/usePendingDocIds', () => ({ default: () => pending }));
vi.mock('../../hooks/useFirebaseLogin', () => ({ default: () => ({ uid: 'uid-1' }) }));
vi.mock('../../hooks/useTicker', () => ({ default: () => new Date('2026-12-29T10:00:00.000Z') }));
vi.mock('../../hooks/useRegisterMessaging', () => ({ default: () => registerMessaging }));
vi.mock('../../hooks/useNotificationPermission', () => ({
  default: () => 'unbekannt',
  pruefeNotificationErlaubnis: vi.fn(),
}));
vi.mock('../../hooks/useWakeLock', () => ({ default: () => false }));
vi.mock('../../hooks/useVehicles', () => ({ default: () => vehicles }));
vi.mock('../../hooks/useAtemschutzEinsatzdaten', () => ({ default: () => teams }));
vi.mock('../../hooks/useAtemschutzGeraete', () => ({
  default: () => devices,
  useAtemschutzSearchGroupIds: () => ['g1'],
}));
vi.mock('../../hooks/useAtemschutzPersonSuggestions', () => ({ default: () => empty }));
vi.mock('../../hooks/useGroupFeuerwehrName', () => ({ default: () => 'musterdorf' }));

const { default: UeberwachungPage } = await import('./UeberwachungPage');

beforeEach(() => {
  vi.clearAllMocks();
  actions.anlegen.mockImplementation(async (input) => ({
    ...input,
    id: 'new-1',
    truppKey: 'k1',
    laufendeNummer: 1,
    status: 'bereit',
  }));
  actions.einsatzauftrag.mockResolvedValue(undefined);
});

function openNewTeam() {
  renderWithIntl(<UeberwachungPage />);
  fireEvent.click(screen.getAllByRole('button', { name: 'Trupp erfassen' })[0]);
}

describe('UeberwachungPage: first team', () => {
  it('goes from the new team straight to the start dialog, without starting the clock', async () => {
    openNewTeam();
    fireEvent.click(screen.getByRole('button', { name: /Anlegen und starten/ }));

    const pressure = await screen.findByLabelText(/Druck beim Abmarsch/);
    expect(actions.anlegen).toHaveBeenCalledWith(
      // The fire department in the spelling of the inventory.
      expect.objectContaining({ truppName: 'Trupp 1', feuerwehr: 'Musterdorf', mitglieder: [] }),
    );
    expect(actions.einsatzauftrag).not.toHaveBeenCalled();
    await waitFor(() => expect(pressure).toHaveFocus());

    fireEvent.change(pressure, { target: { value: '300' } });
    fireEvent.click(
      within(screen.getByRole('dialog', { name: /./ })).getByRole('button', { name: 'Einsatz starten' }),
    );
    await waitFor(() =>
      expect(actions.einsatzauftrag).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'new-1' }),
        expect.objectContaining({ druckAbmarsch: 300 }),
      ),
    );
  });

  it('only creates the team with plain save', async () => {
    openNewTeam();
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(actions.anlegen).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(registerMessaging).toHaveBeenCalled();
  });
});
