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
      { id: 'k4', name: 'Mulde', kategorie: 'aufbau' },
    ],
  }),
}));
vi.mock('../../../hooks/useFahrtenbuchPersons', () => ({
  default: () => ({ persons: [] }),
}));
vi.mock('../../providers/SnackbarProvider', () => ({ useSnackbar: () => showSnackbar }));
vi.mock('../../../hooks/useFahrtenbuchGroupStandort', () => ({
  default: () => ({ standort: { lat: 47.9484, lng: 16.8484 }, configured: true }),
}));
vi.mock('../../../hooks/useGroupServiceArea', () => ({ default: () => undefined }));

import EinteilungRulesAdmin from './EinteilungRulesAdmin';

beforeEach(() => {
  vi.clearAllMocks();
  state.rules = undefined;
});

describe('EinteilungRulesAdmin', () => {
  it('legt eine Stufe an; die Reihenfolge ist der Rang, „gleichwertig" fasst zusammen', async () => {
    renderWithIntl(<EinteilungRulesAdmin groupId="ffnd" />);

    expect(screen.getByRole('button', { name: 'Regeln speichern' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Funktion hinzufügen' }));
    const stage = within(screen.getByTestId('stage-0'));
    for (const shortForm of ['KDT', 'KDTSTV', 'ZKDT']) {
      fireEvent.click(stage.getByRole('button', { name: 'Qualifikation hinzufügen' }));
      const inputs = stage.getAllByLabelText('Qualifikation');
      fireEvent.change(inputs[inputs.length - 1], { target: { value: shortForm } });
    }
    expect(stage.getAllByLabelText('Qualifikation').map((i) => (i as HTMLInputElement).value)).toEqual([
      'KDT',
      'KDTSTV',
      'ZKDT',
    ]);
    // Erster Eintrag kann nicht gleichwertig sein; ZKDT gleichwertig mit KDTSTV.
    const same = stage.getAllByRole('button', { name: 'Gleichwertig wie darüber' });
    expect(same[0]).toBeDisabled();
    fireEvent.click(same[2]);
    expect(same[2]).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Regeln speichern' }));

    await waitFor(() => expect(saveEinteilungRules).toHaveBeenCalledTimes(1));
    const { groupId, rules } = saveEinteilungRules.mock.calls[0][0] as {
      groupId: string;
      rules: { stages: { qualifications: unknown[] }[] };
    };
    expect(groupId).toBe('ffnd');
    expect(rules.stages).toHaveLength(1);
    expect(rules.stages[0].qualifications).toEqual([
      { shortForm: 'KDT', rank: 1 },
      { shortForm: 'KDTSTV', rank: 2 },
      { shortForm: 'ZKDT', rank: 2 },
    ]);
    await waitFor(() => expect(showSnackbar).toHaveBeenCalledWith('Einteilungsregeln gespeichert', 'success'));
  });

  it('zeigt eine gespeicherte Rangliste nach Rang sortiert', () => {
    state.rules = {
      stages: [
        {
          funktion: 'Einsatzleiter',
          qualifications: [
            { shortForm: 'ZKDT', rank: 3 },
            { shortForm: 'KDT', rank: 1 },
          ],
        },
      ],
      vehicles: [],
    };
    renderWithIntl(<EinteilungRulesAdmin groupId="ffnd" />);
    const stage = within(screen.getByTestId('stage-0'));
    expect(stage.getAllByLabelText('Qualifikation').map((i) => (i as HTMLInputElement).value)).toEqual([
      'KDT',
      'ZKDT',
    ]);
    expect(stage.getByLabelText('Rang 1')).toHaveTextContent('1.');
    expect(stage.getByLabelText('Rang 2')).toHaveTextContent('2.');
  });

  it('bietet am Fahrzeug jede Funktion an und legt eine fehlende oben als Funktion an', async () => {
    state.rules = {
      stages: [{ funktion: 'Einsatzleiter', qualifications: [{ shortForm: 'KDT', rank: 1 }] }],
      vehicles: [],
    };
    renderWithIntl(<EinteilungRulesAdmin groupId="ffnd" />);

    fireEvent.click(screen.getByText('KDTFA'));
    fireEvent.click(screen.getByRole('button', { name: 'Position hinzufügen' }));
    const selects = screen.getAllByRole('combobox', { name: 'Funktion' });
    fireEvent.mouseDown(selects[selects.length - 1]);
    fireEvent.click(await screen.findByRole('option', { name: /Maschinist/ }));

    expect(screen.getByTestId('stage-1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Regeln speichern' }));

    await waitFor(() => expect(saveEinteilungRules).toHaveBeenCalledTimes(1));
    const { rules } = saveEinteilungRules.mock.calls[0][0] as {
      rules: { stages: { funktion: string }[]; vehicles: { vehicleName: string; positions: { funktion: string }[] }[] };
    };
    expect(rules.stages.map((s) => s.funktion)).toEqual(['Einsatzleiter', 'Maschinist']);
    expect(rules.vehicles).toEqual([
      expect.objectContaining({ vehicleName: 'KDTFA', positions: [{ funktion: 'Maschinist' }] }),
    ]);
  });

  it('legt eine Anforderung ohne Funktion an und bietet sie am Fahrzeug als Position an', async () => {
    renderWithIntl(<EinteilungRulesAdmin groupId="ffnd" />);

    fireEvent.click(screen.getByRole('button', { name: 'Anforderung hinzufügen' }));
    const stage = within(screen.getByTestId('stage-0'));
    // Ein Name statt der Funktionsauswahl, keine EL-Felder.
    expect(stage.getByLabelText('Anforderung')).toHaveValue('Technik');
    expect(stage.queryByLabelText('einmal je Einsatz')).toBeNull();

    fireEvent.click(screen.getByText('KDTFA'));
    fireEvent.click(screen.getByRole('button', { name: 'Position hinzufügen' }));
    const selects = screen.getAllByRole('combobox', { name: 'Funktion' });
    fireEvent.mouseDown(selects[selects.length - 1]);
    fireEvent.click(await screen.findByRole('option', { name: 'Technik' }));
    fireEvent.click(screen.getByRole('button', { name: 'Regeln speichern' }));

    await waitFor(() => expect(saveEinteilungRules).toHaveBeenCalledTimes(1));
    const { rules } = saveEinteilungRules.mock.calls[0][0] as {
      rules: {
        stages: { funktion: string; requirement?: string }[];
        vehicles: { positions: { funktion: string }[] }[];
      };
    };
    expect(rules.stages).toHaveLength(1);
    expect(rules.stages[0].funktion).toMatch(/^anforderung:/);
    expect(rules.stages[0].requirement).toBe('Technik');
    expect(rules.vehicles[0].positions).toEqual([{ funktion: rules.stages[0].funktion }]);
  });

  it('bietet keine Anhänger und Aufbauten an', () => {
    renderWithIntl(<EinteilungRulesAdmin groupId="ffnd" />);
    expect(screen.getByText('KDTFA')).toBeInTheDocument();
    expect(screen.queryByText('WLA Mulde')).toBeNull();
    expect(screen.queryByText('Anhänger Stromerzeuger')).toBeNull();
    // Gepflegte Art im Katalog, ohne Hinweis im Namen.
    expect(screen.queryByText('Mulde')).toBeNull();
  });
});

