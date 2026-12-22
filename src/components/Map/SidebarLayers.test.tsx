// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl as render } from '../../test-utils/intlRender';

const state = vi.hoisted(() => ({ canEdit: true, firecallId: 'fc1' }));
vi.mock('../../hooks/useFirecall', () => ({
  useFirecallId: () => state.firecallId,
}));
vi.mock('../../hooks/useMapEditor', () => ({
  useMapEditorCanEdit: () => state.canEdit,
}));
vi.mock('../../hooks/useFirecallLayers', () => ({
  // Ascending zIndex, as the provider delivers it.
  useFirecallLayersSorted: () => [
    { id: 'low', name: 'Absperrung', type: 'layer', zIndex: 0 },
    { id: 'high', name: 'Messung', type: 'layer', zIndex: 1 },
  ],
}));
vi.mock('../../hooks/useFirecallItemAdd', () => ({ default: () => vi.fn() }));
vi.mock('../../hooks/useFirecallItemUpdate', () => ({ default: () => vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/einsatz/fc1' }));
vi.mock('../FirecallItems/FirecallItemDialog', () => ({
  default: ({ type }: { type: string }) => <div>new {type}</div>,
}));
vi.mock('../FirecallItems/FirecallItemUpdateDialog', () => ({
  default: ({ item }: { item: { name: string } }) => <div>edit {item.name}</div>,
}));

import SidebarLayers from './SidebarLayers';

describe('SidebarLayers', () => {
  beforeEach(() => {
    state.canEdit = true;
    state.firecallId = 'fc1';
    localStorage.clear();
  });

  it('lists the topmost layer first', () => {
    render(<SidebarLayers />);
    expect(
      screen.getAllByText(/^(Absperrung|Messung)$/).map((e) => e.textContent),
    ).toEqual(['Messung', 'Absperrung']);
  });

  it('opens the dialogs for editing and adding', () => {
    render(<SidebarLayers />);
    fireEvent.click(screen.getByRole('button', { name: 'Messung bearbeiten' }));
    expect(screen.getByText('edit Messung')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Neue Ebene' }));
    expect(screen.getByText('new layer')).toBeInTheDocument();
  });

  it('only shows the layers without write access', () => {
    state.canEdit = false;
    render(<SidebarLayers />);
    expect(screen.getByText('Messung')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /bearbeiten|verschieben|Neue/ })).toBeNull();
  });

  it('is hidden without a firecall', () => {
    state.firecallId = 'unknown';
    const { container } = render(<SidebarLayers />);
    expect(container).toBeEmptyDOMElement();
  });
});
