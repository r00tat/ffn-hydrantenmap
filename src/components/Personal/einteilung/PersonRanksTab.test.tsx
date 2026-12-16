// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_CREW_FUNKTIONEN } from '../../../common/crewFunktionen';
import { renderWithIntl } from '../../../test-utils/intlRender';

const { saveEinteilungRules, savePersonQualificationRanks, showSnackbar, state } = vi.hoisted(() => ({
  saveEinteilungRules: vi.fn(async (_input: unknown) => ({ success: true })),
  savePersonQualificationRanks: vi.fn(async (_input: unknown) => ({ success: true })),
  showSnackbar: vi.fn(),
  state: { rules: undefined as unknown },
}));

vi.mock('../../../app/groups/einteilungRulesActions', () => ({
  saveEinteilungRules,
  savePersonQualificationRanks,
  loadFirecallSamples: async () => ({ firecalls: [] }),
  loadBlaulichtSmsQualifications: async () => ({
    catalog: [
      { shortForm: 'KDT', name: 'Kommandant', order: 1, backgroundColor: '#c00', color: '#fff' },
      { shortForm: 'TLF', name: 'Maschinist TLF', order: 2, backgroundColor: '#00c', color: '#fff' },
    ],
    recipients: [
      { recipientId: 'r1', name: 'Muster Max', shortForms: ['KDT'] },
      { recipientId: 'alarm-uuid-2', name: 'Beispiel Erika', shortForms: ['TLF'] },
    ],
  }),
}));
vi.mock('../../../hooks/useEinteilungRules', () => ({
  default: () => ({ rules: state.rules, loaded: true }),
}));
vi.mock('../../../hooks/useGroupCrewFunktionen', () => ({
  default: () => BUILTIN_CREW_FUNKTIONEN,
}));
vi.mock('../../../hooks/useKostenersatzVehicles', () => ({
  useKostenersatzVehicles: () => ({
    vehicles: [
      { id: 'k1', name: 'KDTFA' },
      { id: 'k2', name: 'WLA Mulde' },
      { id: 'k3', name: 'Anhänger Stromerzeuger' },
    ],
  }),
}));
vi.mock('../../../hooks/useFahrtenbuchPersons', () => ({
  default: () => ({
    persons: [
      { id: 'p1', name: 'Max Muster', blaulichtSmsRecipientId: 'r1', active: true },
      { id: 'p2', name: 'Erika Beispiel', active: true, qualifikationRang: { KDT: 2 } },
      { id: 'p3', name: 'Hans Probe', active: true },
      { id: 'p4', name: 'Rita Reserve', active: true, reserve: true },
    ],
  }),
}));
vi.mock('../../providers/SnackbarProvider', () => ({ useSnackbar: () => showSnackbar }));

import PersonRanksTab from './PersonRanksTab';

beforeEach(() => {
  vi.clearAllMocks();
  state.rules = undefined;
});

describe('PersonRanksTab', () => {
  it('zeigt die Ränge als Tabelle: Person × Qualifikation, Alarm über ID oder Namen', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);

    // Ohne Regeln sind alle Qualifikationen Spalten.
    const maxKdt = await screen.findByLabelText('Rang von Max Muster in KDT');
    expect(maxKdt).toHaveValue(null);
    // Max hat KDT laut Alarm (ID), Erika TLF (fremde ID, Name genügt).
    expect(maxKdt).toHaveAttribute('placeholder', '50');
    expect(maxKdt).toHaveAttribute('max', '100');
    expect(screen.getByLabelText('Rang von Erika Beispiel in TLF')).toHaveAttribute('placeholder', '50');
    expect(screen.getByLabelText('Rang von Max Muster in TLF')).toHaveAttribute('placeholder', '');
    // Erikas Rang aus der App, ohne KDT im Alarm.
    expect(screen.getByLabelText('Rang von Erika Beispiel in KDT')).toHaveValue(2);
    // Ohne bekannte Qualifikation und Reserve nicht in der Vorgabe.
    expect(screen.queryByLabelText('Rang von Hans Probe in KDT')).toBeNull();
    expect(screen.queryByLabelText(/Rita Reserve/)).toBeNull();
  });

  it('findet Personen ohne Qualifikation über die Suche und den Schalter', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);
    await screen.findByLabelText('Rang von Max Muster in KDT');

    fireEvent.change(screen.getByLabelText('Person suchen'), { target: { value: 'hans' } });
    expect(screen.getByLabelText('Rang von Hans Probe in KDT')).toBeInTheDocument();
    expect(screen.queryByLabelText('Rang von Max Muster in KDT')).toBeNull();

    fireEvent.change(screen.getByLabelText('Person suchen'), { target: { value: '' } });
    fireEvent.click(screen.getByLabelText('Nur mit Qualifikation'));
    expect(screen.getByLabelText('Rang von Hans Probe in KDT')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Rita Reserve/)).toBeNull();
  });

  it('zeigt mit Regeln nur deren Qualifikationen, auf Wunsch alle', async () => {
    state.rules = {
      stages: [{ funktion: 'Gruppenkommandant', qualifications: [{ shortForm: 'KDT', rank: 1 }] }],
      vehicles: [],
    };
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);
    await screen.findByLabelText('Rang von Max Muster in KDT');
    expect(screen.queryByLabelText('Rang von Erika Beispiel in TLF')).toBeNull();

    fireEvent.click(screen.getByLabelText('Alle Qualifikationen'));
    expect(screen.getByLabelText('Rang von Erika Beispiel in TLF')).toBeInTheDocument();
  });

  it('speichert geänderte Ränge zusammen mit den bestehenden', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);

    fireEvent.change(await screen.findByLabelText('Rang von Max Muster in KDT'), {
      target: { value: '1' },
    });
    fireEvent.change(screen.getByLabelText('Rang von Erika Beispiel in TLF'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ränge speichern' }));

    await waitFor(() =>
      expect(savePersonQualificationRanks).toHaveBeenCalledWith({
        groupId: 'ffnd',
        ranks: [
          { personId: 'p1', qualifikationRang: { KDT: 1 } },
          { personId: 'p2', qualifikationRang: { KDT: 2, TLF: 3 } },
        ],
      }),
    );
  });

  it('entfernt einen Rang, wenn die Zelle geleert wird', async () => {
    renderWithIntl(<PersonRanksTab groupId="ffnd" />);

    fireEvent.change(await screen.findByLabelText('Rang von Erika Beispiel in KDT'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ränge speichern' }));

    await waitFor(() =>
      expect(savePersonQualificationRanks).toHaveBeenCalledWith({
        groupId: 'ffnd',
        ranks: [{ personId: 'p2', qualifikationRang: {} }],
      }),
    );
  });
});
