// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  current: { id: 'unknown', name: '' } as { id?: string; name: string },
  pathname: '/einsatz/fc1/details',
  exists: true,
  previous: { name: 'Brand', date: '2026-12-30T10:00:00Z' } as Record<string, unknown>,
  setDocLocal: vi.fn(),
  logChange: vi.fn(),
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  deleteField: () => 'DELETE',
  getDoc: async () => ({ exists: () => mocks.exists }),
}));
vi.mock('next/navigation', () => ({ usePathname: () => mocks.pathname }));
vi.mock('../firebase/firebase', () => ({ firestore: {} }));
vi.mock('../firebase/firestore', () => ({ FIRECALL_COLLECTION_ID: 'call' }));
vi.mock('../../lib/firestoreClient', () => ({ setDocLocal: mocks.setDocLocal }));
vi.mock('../../hooks/cachedDocData', () => ({ cachedDocData: async () => mocks.previous }));
vi.mock('../../hooks/useAuditLog', () => ({ useAuditLog: () => mocks.logChange }));
vi.mock('../../hooks/useFirecall', () => ({ default: () => mocks.current }));
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({ email: 'user@example.com', hasFirebaseUser: true }),
}));

import { useDashboardFirecall, usePatchFirecall } from './useDashboardFirecall';

beforeEach(() => {
  mocks.pathname = '/einsatz/fc1/details';
  mocks.exists = true;
  mocks.setDocLocal.mockReset();
  mocks.logChange.mockReset();
});

describe('useDashboardFirecall', () => {
  it('waits while the provider still holds another firecall', () => {
    mocks.current = { id: 'latest', name: 'Other' };
    const { result } = renderHook(() => useDashboardFirecall());
    expect(result.current).toEqual({ firecall: undefined, notFound: false });
  });

  it('reports a firecall that does not exist instead of showing the latest one', async () => {
    mocks.current = { id: 'latest', name: 'Other' };
    mocks.exists = false;
    const { result } = renderHook(() => useDashboardFirecall());
    await waitFor(() => expect(result.current.notFound).toBe(true));
    expect(result.current.firecall).toBeUndefined();
  });

  it('uses the current firecall on a page without an ID', () => {
    mocks.pathname = '/details';
    mocks.current = { id: 'latest', name: 'Other' };
    const { result } = renderHook(() => useDashboardFirecall());
    expect(result.current.firecall?.id).toBe('latest');
  });
});

describe('usePatchFirecall', () => {
  const patch = async (value: Parameters<ReturnType<typeof usePatchFirecall>>[0]) => {
    const { result } = renderHook(() => usePatchFirecall('fc1'));
    await act(() => result.current(value));
    return mocks.setDocLocal.mock.calls[0];
  };

  it('writes only the changed fields', async () => {
    const [ref, data, options] = await patch({ eintreffen: 'now' });
    expect(ref).toBe('call/fc1');
    expect(data).toEqual({
      eintreffen: 'now',
      updatedAt: expect.any(String),
      updatedBy: 'user@example.com',
    });
    expect(options).toEqual({ merge: true });
  });

  it('clears a time but never the date', async () => {
    const [, data] = await patch({ abruecken: undefined, date: undefined });
    expect(data.abruecken).toBe('DELETE');
    expect(data).not.toHaveProperty('date');
  });

  it('logs deleting as such, with the state before', async () => {
    await patch({ deleted: true });
    expect(mocks.logChange).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'delete',
        elementName: 'Brand',
        previousValue: mocks.previous,
      }),
    );
  });
});
