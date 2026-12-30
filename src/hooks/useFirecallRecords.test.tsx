// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { TimelineDoc } from '../common/firecallTimeline';
import { type TimelineState, TimelineStateContext } from './timeline/TimelineContext';

const live = vi.hoisted(() => vi.fn());
vi.mock('./useFirebaseCollection', () => ({ useFirebaseCollectionState: live }));
vi.mock('./useFirecall', () => ({ useFirecallId: () => 'call1' }));
vi.mock('./useMapEditor', () => ({ useHistoryPathSegments: () => ['history', 'h1'] }));
vi.mock('firebase/firestore', () => ({
  where: (...args: unknown[]) => args,
  orderBy: (...args: unknown[]) => args,
}));
vi.mock('../components/firebase/firestore', () => ({ FIRECALL_COLLECTION_ID: 'call' }));

const { default: useFirecallRecords } = await import('./useFirecallRecords');

const past: TimelineDoc[] = [
  { id: '1', name: 'b', layer: 'x' },
  { id: '2', name: 'a', layer: 'x' },
  { id: '3', name: 'c', layer: 'y' },
  { id: '4', layer: 'x' },
  { id: '5', name: 'd', layer: 'x', deleted: true },
];

const wrapper = ({ children }: { children: ReactNode }) => (
  <TimelineStateContext.Provider
    value={{ documents: { item: past, layer: [], location: [] } } as unknown as TimelineState}
  >
    {children}
  </TimelineStateContext.Provider>
);

const filterFn = (doc: TimelineDoc) => doc.deleted !== true;

describe('useFirecallRecords', () => {
  live.mockReturnValue({ records: [{ id: 'live' }] });

  it('reads the live or snapshot documents without a replay', () => {
    const { result } = renderHook(() => useFirecallRecords('item'));
    expect(result.current).toEqual([{ id: 'live' }]);
    expect(live.mock.lastCall?.[0].pathSegments).toEqual(['call1', 'history', 'h1', 'item']);
  });

  it('reads locations live, snapshots do not contain them', () => {
    renderHook(() => useFirecallRecords('location'));
    expect(live.mock.lastCall?.[0].pathSegments).toEqual(['call1', 'location']);
  });

  it('filters and sorts the replayed documents like the query would', () => {
    const { result } = renderHook(
      () =>
        useFirecallRecords<TimelineDoc>('item', {
          equals: { field: 'layer', value: 'x' },
          orderByField: 'name',
          filterFn,
        }),
      { wrapper },
    );
    expect(result.current.map(({ id }) => id)).toEqual(['2', '1']);
  });
});
