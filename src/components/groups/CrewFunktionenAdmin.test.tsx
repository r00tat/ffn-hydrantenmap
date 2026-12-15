// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveCrewFunktionen, type CrewFunktionDef } from '../../common/crewFunktionen';
import { renderWithIntl as render } from '../../test-utils/intlRender';

const { saveMock, canMock, state } = vi.hoisted(() => ({
  // Wie der Listener: Nach dem Speichern liest die Seite den neuen Stand.
  saveMock: vi.fn(async (req: { groupId: string; funktionen: CrewFunktionDef[] }) => {
    if (!state.listenerLate) state.stored = req.funktionen;
    return { success: true };
  }),
  canMock: vi.fn(() => true),
  state: {
    stored: undefined as unknown,
    // Der Listener meldet sich erst nach der Antwort der Server Action.
    listenerLate: false,
    cache: undefined as { stored: unknown; list: CrewFunktionDef[] } | undefined,
  },
}));

vi.mock('../../app/groups/crewFunktionenActions', () => ({
  saveCrewFunktionen: (req: { groupId: string; funktionen: CrewFunktionDef[] }) => saveMock(req),
}));
vi.mock('../../hooks/usePermissions', () => ({ useCan: () => canMock() }));
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({ myGroups: [{ id: 'g1', name: 'FF Musterdorf' }] }),
}));
vi.mock('../../hooks/useGroupCrewFunktionen', () => ({
  // Wie der echte Hook: eine neue Liste nur bei einem neuen Snapshot.
  default: () => {
    if (!state.cache || state.cache.stored !== state.stored) {
      state.cache = { stored: state.stored, list: resolveCrewFunktionen(state.stored) };
    }
    return state.cache.list;
  },
}));
vi.mock('../monitor/MonitorGroupSwitcher', () => ({ default: () => null }));
vi.mock('../providers/SnackbarProvider', () => ({ useSnackbar: () => vi.fn() }));

const { default: CrewFunktionenAdmin, moveById } = await import('./CrewFunktionenAdmin');

const rows = () => screen.getAllByTestId('crew-funktion-row');
const row = (shortForm: string) =>
  rows().find(
    (r) => (within(r).getByLabelText('Kürzel') as HTMLInputElement).value === shortForm,
  )!;
const saved = () => saveMock.mock.calls.at(-1)![0].funktionen;

beforeEach(() => {
  vi.clearAllMocks();
  canMock.mockReturnValue(true);
  state.stored = undefined;
  state.listenerLate = false;
  state.cache = undefined;
});

describe('CrewFunktionenAdmin', () => {
  it('zeigt die Grundfunktionen mit den Vorgabefarben', () => {
    render(<CrewFunktionenAdmin groupId="g1" />);
    expect(rows()).toHaveLength(6);
    expect((within(row('EL')).getByLabelText('Hintergrund') as HTMLInputElement).value).toBe(
      '#e200ff',
    );
    expect((within(row('ZK')).getByLabelText('Rahmen') as HTMLInputElement).value).toBe(
      '#000000',
    );
  });

  it('ändert Kürzel und Farbe und speichert für die Gruppe', async () => {
    render(<CrewFunktionenAdmin groupId="g1" />);
    fireEvent.change(within(row('MA')).getByLabelText('Hintergrund'), {
      target: { value: '#123456' },
    });
    fireEvent.change(within(row('MA')).getByLabelText('Kürzel'), { target: { value: 'MASCH' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalled());
    expect(saveMock.mock.calls[0][0].groupId).toBe('g1');
    expect(saved().find((f) => f.id === 'Maschinist')).toMatchObject({
      shortForm: 'MASCH',
      backgroundColor: '#123456',
    });
  });

  it('legt eine eigene Funktion an und löscht sie wieder; Grundfunktionen nicht', async () => {
    render(<CrewFunktionenAdmin groupId="g1" />);
    expect(within(row('FM')).queryByRole('button', { name: 'Löschen' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Funktion hinzufügen' }));
    expect(rows()).toHaveLength(7);
    const neu = rows()[6];
    fireEvent.change(within(neu).getByLabelText('Name'), { target: { value: 'Sanitäter' } });
    fireEvent.change(within(neu).getByLabelText('Kürzel'), { target: { value: 'SAN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    expect(saved().at(-1)).toMatchObject({ name: 'Sanitäter', shortForm: 'SAN' });

    fireEvent.click(within(row('SAN')).getByRole('button', { name: 'Löschen' }));
    expect(rows()).toHaveLength(6);
  });

  it('verschiebt eine Funktion nach oben', async () => {
    render(<CrewFunktionenAdmin groupId="g1" />);
    fireEvent.click(within(row('EL')).getByRole('button', { name: 'Nach oben' }));
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalled());
    expect(saved().map((f) => f.id).slice(-2)).toEqual(['Einsatzleiter', 'Zugskommandant']);
  });

  it('bietet je Zeile einen Griff zum Ziehen an', () => {
    render(<CrewFunktionenAdmin groupId="g1" />);
    for (const r of screen.getAllByTestId('crew-funktion-row')) {
      expect(within(r).getByLabelText('Zum Verschieben ziehen')).toBeInTheDocument();
    }
  });

  it('springt nach dem Speichern nicht auf den alten Stand zurück', async () => {
    state.listenerLate = true;
    const { rerender } = render(<CrewFunktionenAdmin groupId="g1" />);
    const order = () =>
      rows().map((r) => (within(r).getByLabelText('Kürzel') as HTMLInputElement).value);
    fireEvent.click(within(row('EL')).getByRole('button', { name: 'Nach oben' }));
    const moved = order();
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled());
    expect(order()).toEqual(moved);
    // Jetzt kommt der Snapshot an.
    state.stored = saved();
    rerender(<CrewFunktionenAdmin groupId="g1" />);
    expect(order()).toEqual(moved);
  });

  it('blendet eine Funktion aus', async () => {
    render(<CrewFunktionenAdmin groupId="g1" />);
    fireEvent.click(within(row('ZK')).getByRole('checkbox', { name: 'Ausgeblendet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(saveMock).toHaveBeenCalled());
    expect(saved().find((f) => f.id === 'Zugskommandant')?.hidden).toBe(true);
  });

  it('setzt auf die Vorgaben zurück', async () => {
    state.stored = [{ id: 'Maschinist', name: 'Maschinist', shortForm: 'X' }];
    render(<CrewFunktionenAdmin groupId="g1" />);
    expect(row('X')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Vorgaben wiederherstellen' }));
    expect(row('MA')).toBeDefined();
  });

  it('zeigt ohne Recht nur einen Hinweis', () => {
    canMock.mockReturnValue(false);
    render(<CrewFunktionenAdmin groupId="g1" />);
    expect(screen.queryAllByTestId('crew-funktion-row')).toHaveLength(0);
  });
});

describe('moveById', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const ids = (l: { id: string }[]) => l.map((e) => e.id);

  it('setzt das gezogene Element an die Stelle des Ziels', () => {
    expect(ids(moveById(list, 'c', 'a'))).toEqual(['c', 'a', 'b']);
    expect(ids(moveById(list, 'a', 'c'))).toEqual(['b', 'c', 'a']);
  });

  it('lässt die Liste bei unbekanntem Ziel unverändert', () => {
    expect(ids(moveById(list, 'a', undefined))).toEqual(['a', 'b', 'c']);
    expect(ids(moveById(list, 'x', 'b'))).toEqual(['a', 'b', 'c']);
  });
});
