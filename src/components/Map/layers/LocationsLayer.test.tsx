// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ active: false, useLocations: vi.fn() }));
vi.mock('react-leaflet', () => ({
  LayerGroup: ({ children }: { children: ReactNode }) => <>{children}</>,
  useMap: () => ({}),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../../hooks/timeline/TimelineContext', () => ({
  useTimelineControls: () => ({ active: mocks.active }),
}));
vi.mock('../../../hooks/useFirecallLayers', () => ({ useFirecallLayers: () => ({}) }));
vi.mock('../../../hooks/useFirecallLocations', () => ({ default: mocks.useLocations }));
vi.mock('../../Einsatzorte/EinsatzortEditDialog', () => ({ default: () => null }));
vi.mock('../../FirecallItems/elements/FirecallElement', () => ({
  default: ({
    item,
    options,
  }: {
    item: { draggable?: boolean };
    options: { onContextMenu: (item: unknown, event: unknown) => void };
  }) => (
    <button
      onClick={() =>
        options.onContextMenu(item, {
          originalEvent: { clientX: 0, clientY: 0 },
        })
      }
    >
      {item.draggable ? 'draggable' : 'fixed'}
    </button>
  ),
}));

const { default: LocationsLayer } = await import('./LocationsLayer');

describe('LocationsLayer', () => {
  beforeEach(() => {
    mocks.active = false;
    mocks.useLocations.mockReturnValue({
      locations: [{ id: 'a', name: 'Musterort', lat: 47, lng: 16 }],
      updateLocation: vi.fn(),
    });
  });

  it('lets locations be moved and edited', () => {
    render(<LocationsLayer />);
    fireEvent.click(screen.getByText('draggable'));
    expect(screen.getByText('Bearbeiten')).toBeVisible();
  });

  it('only shows them during a replay', () => {
    mocks.active = true;
    render(<LocationsLayer />);
    expect(mocks.useLocations).toHaveBeenLastCalledWith({ replayed: true });
    fireEvent.click(screen.getByText('fixed'));
    expect(screen.getByRole('menu')).toBeVisible();
    expect(screen.queryByText('Bearbeiten')).toBeNull();
  });
});
