// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DASHBOARD_TEMPLATES } from '../common/firecallDashboard';

const mocks = vi.hoisted(() => ({
  login: {} as Record<string, unknown>,
  next: undefined as undefined | ((snapshot: unknown) => void),
  fail: undefined as undefined | ((err: Error) => void),
  setDocLocal: vi.fn(),
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  onSnapshot: (_ref: unknown, next: never, fail: never) => {
    mocks.next = next;
    mocks.fail = fail;
    return () => {};
  },
}));
vi.mock('../components/firebase/firebase', () => ({ firestore: {} }));
vi.mock('../lib/firestoreClient', () => ({ setDocLocal: mocks.setDocLocal }));
vi.mock('./useFirebaseLogin', () => ({ default: () => mocks.login }));

import useFirecallDashboard from './useFirecallDashboard';

const snapshot = (firecallDashboard?: unknown) => ({ data: () => ({ firecallDashboard }) });

beforeEach(() => {
  mocks.login = { uid: 'u1', isSignedIn: true };
  mocks.next = undefined;
  mocks.setDocLocal.mockReset();
});

describe('useFirecallDashboard', () => {
  it('knows no layout until the settings arrived', () => {
    const { result } = renderHook(() => useFirecallDashboard());
    expect(result.current.layout).toBeUndefined();
    act(() => mocks.next?.(snapshot({ template: 'scba' })));
    expect(result.current.layout?.template).toBe('scba');
  });

  it('shows the default when the settings cannot be read', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useFirecallDashboard());
    act(() => mocks.fail?.(new Error('denied')));
    expect(result.current.layout?.widgets).toEqual(DASHBOARD_TEMPLATES.standard);
  });

  it('gives guests the default without reading or writing', () => {
    mocks.login = { uid: 'g1', isSignedIn: true, firecall: 'fc1' };
    const { result } = renderHook(() => useFirecallDashboard());
    expect(result.current.editable).toBe(false);
    expect(result.current.layout?.template).toBe('standard');
    expect(mocks.next).toBeUndefined();
    act(() => result.current.save('scba', []));
    expect(mocks.setDocLocal).not.toHaveBeenCalled();
  });

  it('replaces the stored layout as a whole and shows it at once', () => {
    const { result } = renderHook(() => useFirecallDashboard());
    act(() => mocks.next?.(snapshot()));
    act(() => result.current.save('standard', [{ id: 'diary', size: 'L' }]));
    expect(mocks.setDocLocal).toHaveBeenCalledWith(
      'userSettings/u1',
      {
        firecallDashboard: { template: 'standard', widgets: [{ id: 'diary', size: 'L' }] },
        updatedAt: expect.any(String),
      },
      { mergeFields: ['firecallDashboard', 'updatedAt'] },
    );
    expect(result.current.layout?.widgets).toEqual([{ id: 'diary', size: 'L' }]);
  });
});
