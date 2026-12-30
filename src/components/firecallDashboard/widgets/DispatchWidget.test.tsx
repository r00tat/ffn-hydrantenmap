// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WidgetSize } from '../../../common/firecallDashboard';
import { renderWithIntl } from '../../../test-utils/intlRender';
import { type DashboardContextValue, DashboardProvider } from '../dashboardContext';

const mocks = vi.hoisted(() => ({
  crew: [] as unknown[],
  vehicles: [] as unknown[],
  assignVehicle: vi.fn(async () => undefined),
  dispatch: vi.fn(() => null),
}));
vi.mock('../../../hooks/useCrewAssignments', () => ({
  default: () => ({
    crewAssignments: mocks.crew,
    syncFromAlarms: vi.fn(),
    assignVehicle: mocks.assignVehicle,
  }),
}));
vi.mock('../../../hooks/useEinteilungRules', () => ({
  default: () => ({ rules: undefined, loaded: true }),
}));
vi.mock('../../../hooks/useVehicles', () => ({ default: () => ({ vehicles: mocks.vehicles }) }));
vi.mock('../../../hooks/useOwnFleet', async () => {
  const { ownFleet } = await import('../../../common/vehicleGroups');
  return { default: () => ownFleet('Musterdorf', ['TLF']) };
});
vi.mock('../../pages/CrewDispatch', () => ({ default: mocks.dispatch }));

const { default: DispatchWidget } = await import('./DispatchWidget');

const person = (id: string, name: string, vehicleId: string | null = null) => ({
  id,
  recipientId: id,
  name,
  vehicleId,
  vehicleName: '',
  funktion: 'Feuerwehrmann',
  source: 'manual',
});
const show = (size: WidgetSize, canWrite = true) =>
  renderWithIntl(
    <DashboardProvider
      value={{ firecall: { id: 'fc1' }, alarms: [], canWrite } as unknown as DashboardContextValue}
    >
      <DispatchWidget size={size} />
    </DashboardProvider>,
  );

describe('DispatchWidget', () => {
  beforeEach(() => {
    mocks.assignVehicle.mockClear();
    mocks.crew = [person('p1', 'Bert'), person('p2', 'Anna'), person('p3', 'Carl', 'v1')];
    mocks.vehicles = [
      { id: 'v1', type: 'vehicle', name: 'TLF', fw: 'Musterdorf' },
      { id: 'v2', type: 'vehicle', name: 'RTW', fw: 'Rettung' },
    ];
  });

  it('counts who still needs a vehicle', () => {
    show('S');
    expect(screen.getByText('2')).toBeVisible();
    expect(screen.getByText('ohne Fahrzeug, 3 insgesamt')).toBeVisible();
  });

  it('assigns a person to an own vehicle', () => {
    show('M');
    expect(screen.queryByText('Carl')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Anna einem Fahrzeug zuteilen' }));
    expect(screen.queryByRole('menuitem', { name: 'RTW' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'TLF' }));
    expect(mocks.assignVehicle).toHaveBeenCalledWith('p2', 'v1', 'TLF');
  });

  it('says how to go on without a vehicle', () => {
    mocks.vehicles = [];
    show('M');
    expect(screen.getByText(/Noch kein eigenes Fahrzeug/)).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('only shows the names without write access', () => {
    show('M', false);
    expect(screen.getByText('Anna')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('has the whole assignment when expanded, with the alarms of the dashboard', () => {
    show('L');
    expect(mocks.dispatch).toHaveBeenCalledWith({ embedded: true, alarms: [] }, undefined);
  });
});
