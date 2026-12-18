// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DispatchOrder } from '../../common/crewProposal/dispatchOrder';

const { updateDocLocal } = vi.hoisted(() => ({ updateDocLocal: vi.fn() }));
vi.mock('../../lib/firestoreClient', () => ({ updateDocLocal }));
vi.mock('../firebase/firebase', () => ({ firestore: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join('/') }),
}));

const { default: usePersistDispatchOrder } = await import('./usePersistDispatchOrder');

const order = (name: string, vehicles: string[]): DispatchOrder => ({
  id: name,
  name,
  levels: [],
  vehicles,
});

type Props = Parameters<typeof usePersistDispatchOrder>[0];

beforeEach(() => updateDocLocal.mockClear());

describe('usePersistDispatchOrder', () => {
  it('schreibt die bestimmte Ordnung an den Einsatz', () => {
    renderHook(() =>
      usePersistDispatchOrder({
        firecallId: 'fc1',
        stored: undefined,
        order: order('B', ['TB 23/12', 'KRF-S']),
        enabled: true,
      }),
    );
    expect(updateDocLocal).toHaveBeenCalledWith(
      { path: 'call/fc1' },
      { dispatchOrder: { id: 'B', name: 'B', vehicles: ['TB 23/12', 'KRF-S'] } },
    );
  });

  it('schreibt nicht, was schon am Einsatz steht, und nicht ohne Freigabe', () => {
    renderHook(() =>
      usePersistDispatchOrder({
        firecallId: 'fc1',
        stored: { id: 'B', name: 'B', vehicles: ['TB 23/12'] },
        order: order('B', ['TB 23/12']),
        enabled: true,
      }),
    );
    renderHook(() =>
      usePersistDispatchOrder({
        firecallId: 'fc1',
        stored: undefined,
        order: order('B', ['TB 23/12']),
        enabled: false,
      }),
    );
    expect(updateDocLocal).not.toHaveBeenCalled();
  });

  it('überschreibt eine fremde Wahl erst, wenn sich die eigene ändert', () => {
    const { rerender } = renderHook((props: Props) => usePersistDispatchOrder(props), {
      initialProps: {
        firecallId: 'fc1',
        stored: { id: 'A', name: 'A', vehicles: ['KDTFA'] },
        order: order('A', ['KDTFA']),
        enabled: true,
      },
    });
    // Ein anderes Tablet wählt B: hier ändert sich nichts, also kein Zurückschreiben.
    rerender({
      firecallId: 'fc1',
      stored: { id: 'B', name: 'B', vehicles: ['TB 23/12'] },
      order: order('A', ['KDTFA']),
      enabled: true,
    });
    expect(updateDocLocal).not.toHaveBeenCalled();
    // Hier schaltet jemand auf C um.
    rerender({
      firecallId: 'fc1',
      stored: { id: 'B', name: 'B', vehicles: ['TB 23/12'] },
      order: order('C', ['KRF-S']),
      enabled: true,
    });
    expect(updateDocLocal).toHaveBeenCalledTimes(1);
  });

  it('ergänzt die ID an einem älteren Stand ohne sie', () => {
    renderHook(() =>
      usePersistDispatchOrder({
        firecallId: 'fc1',
        stored: { name: 'B', vehicles: ['TB 23/12'] },
        order: order('B', ['TB 23/12']),
        enabled: true,
      }),
    );
    expect(updateDocLocal).toHaveBeenCalledWith(
      { path: 'call/fc1' },
      { dispatchOrder: { id: 'B', name: 'B', vehicles: ['TB 23/12'] } },
    );
  });
});
