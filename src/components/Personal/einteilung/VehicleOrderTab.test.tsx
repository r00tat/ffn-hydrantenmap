// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../../test-utils/intlRender';

const { saveDispatchOrders, showSnackbar, state } = vi.hoisted(() => ({
  saveDispatchOrders: vi.fn(async (_input: unknown) => ({ success: true })),
  showSnackbar: vi.fn(),
  state: { rules: undefined as unknown },
}));

vi.mock('../../../app/groups/einteilungRulesActions', () => ({ saveDispatchOrders }));
vi.mock('../../../hooks/useEinteilungRules', () => ({
  default: () => ({ rules: state.rules, loaded: true }),
}));
vi.mock('../../../hooks/useKostenersatzVehicles', () => ({
  useKostenersatzVehicles: () => ({
    vehicles: [
      { id: 'k1', name: 'KDTFA' },
      { id: 'k2', name: 'RLFA' },
      { id: 'k3', name: 'WLA Mulde' },
    ],
  }),
}));
vi.mock('../../providers/SnackbarProvider', () => ({ useSnackbar: () => showSnackbar }));

import VehicleOrderTab from './VehicleOrderTab';

beforeEach(() => {
  vi.clearAllMocks();
  state.rules = undefined;
});

describe('VehicleOrderTab', () => {
  it('legt eine Regel mit allen Fahrzeugen an und speichert nur die Ausrückeordnungen', async () => {
    renderWithIntl(<VehicleOrderTab groupId="ffnd" />);
    expect(screen.getByText(/Noch keine Ausrückeordnung/)).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Ausrückeordnung speichern' });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Regel hinzufügen' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Brand groß' } });
    fireEvent.click(screen.getByRole('button', { name: 'B3' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'KDTFA rückt aus' }));
    fireEvent.click(save);
    await waitFor(() =>
      expect(saveDispatchOrders).toHaveBeenCalledWith({
        groupId: 'ffnd',
        dispatchOrders: [
          expect.objectContaining({ name: 'Brand groß', levels: ['B3'], vehicles: ['RLFA'] }),
        ],
      }),
    );
    expect(showSnackbar).toHaveBeenCalledWith('Ausrückeordnung gespeichert', 'success');
  });

  it('löscht eine gespeicherte Regel', async () => {
    state.rules = {
      stages: [],
      vehicles: [],
      dispatchOrders: [{ id: 'a', name: 'Standard', levels: [], vehicles: ['RLFA', 'KDTFA'] }],
    };
    renderWithIntl(<VehicleOrderTab groupId="ffnd" />);
    expect(screen.getByDisplayValue('Standard')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Regel löschen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ausrückeordnung speichern' }));
    await waitFor(() =>
      expect(saveDispatchOrders).toHaveBeenCalledWith({ groupId: 'ffnd', dispatchOrders: [] }),
    );
  });
});
