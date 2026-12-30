// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '../../test-utils/intlRender';
import { FirecallLocation } from '../firebase/firestore';
import EinsatzorteTable from './EinsatzorteTable';

vi.mock('./LocationMapPicker', () => ({ default: () => null }));
vi.mock('./VehicleAutocomplete', () => ({ default: () => null }));
vi.mock('./geocode', () => ({
  geocodableAddress: () => undefined,
  geocodeTargetForChange: () => undefined,
  geocodeAddress: vi.fn(),
}));

const LOCATION = {
  id: 'l1',
  name: 'Keller',
  street: 'Hauptplatz',
  status: 'offen',
  vehicles: {},
  created: '2026-10-19T10:00:00Z',
} as unknown as FirecallLocation;

function table(overrides: Partial<React.ComponentProps<typeof EinsatzorteTable>> = {}) {
  return (
    <EinsatzorteTable
      locations={[LOCATION]}
      onUpdate={vi.fn()}
      onDelete={vi.fn()}
      onAdd={vi.fn()}
      mapVehicles={[]}
      kostenersatzVehicleNames={new Set()}
      sort={{ field: 'created', direction: 'asc', onSort: vi.fn() }}
      {...overrides}
    />
  );
}

describe('EinsatzorteTable', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ends with an input row that adds a location on Enter', async () => {
    const onAdd = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(table({ onAdd }));
    expect(screen.getByDisplayValue('Keller')).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText('Neue Adresse...'), 'Garage{Enter}');
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ name: 'Garage' }));
  });

  it('keeps what was typed for a new location when the list updates', async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithIntl(table());
    await user.type(screen.getByPlaceholderText('Neue Adresse...'), 'Gar');
    rerender(table({ locations: [{ ...LOCATION }] }));
    expect(screen.getByPlaceholderText('Neue Adresse...')).toHaveValue('Gar');
  });

  it('has neither input row nor delete button without write access', () => {
    renderWithIntl(table({ readOnly: true }));
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.queryByPlaceholderText('Neue Adresse...')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Löschen' })).toBeNull();
  });

  it('asks the page to sort', async () => {
    const onSort = vi.fn();
    const user = userEvent.setup();
    renderWithIntl(table({ sort: { field: 'created', direction: 'asc', onSort } }));
    await user.click(screen.getByRole('button', { name: 'Adresse' }));
    expect(onSort).toHaveBeenCalledWith('address');
  });

  it('shows cards on a narrow screen', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderWithIntl(table());
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByDisplayValue('Keller')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Neue Adresse...')).toBeInTheDocument();
  });
});
