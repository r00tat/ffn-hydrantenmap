// @vitest-environment jsdom
import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeSnapshot {
  empty: boolean;
  docs: { id: string; data: () => Record<string, unknown> }[];
  metadata: { fromCache: boolean };
  docChanges: () => unknown[];
}

const mocks = vi.hoisted(() => ({
  listeners: [] as {
    includeMetadataChanges: boolean;
    next: (snapshot: unknown) => void;
    error?: (err: Error) => void;
  }[],
  pathname: '/',
  login: {
    isAuthorized: true,
    hasFirebaseUser: true,
    groups: ['ffnd'],
    offlineAuth: false,
  },
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn((_db: unknown, _collection: string, id: string) => ({ docId: id })),
  limit: vi.fn(() => ({})),
  orderBy: vi.fn(() => ({})),
  query: vi.fn(() => ({ isQuery: true })),
  where: vi.fn(() => ({})),
  waitForPendingWrites: vi.fn(() => Promise.resolve()),
  onSnapshot: vi.fn((ref: { docId?: string }, ...args: unknown[]) => {
    if (ref.docId) {
      (args[0] as (d: unknown) => void)({
        id: ref.docId,
        exists: () => true,
        data: () => ({ name: ref.docId }),
      });
      return vi.fn();
    }
    const hasOptions = typeof args[0] === 'object';
    const [next, error] = (hasOptions ? args.slice(1) : args) as [
      (snapshot: unknown) => void,
      ((err: Error) => void) | undefined,
    ];
    mocks.listeners.push({ includeMetadataChanges: hasOptions, next, error });
    return vi.fn();
  }),
}));
vi.mock('../components/firebase/firebase', () => ({ db: {}, firestore: {} }));
vi.mock('./useFirebaseLogin', () => ({ default: () => mocks.login }));
vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  usePathname: () => mocks.pathname,
}));

import EinsatzClient from '../app/einsatz/[firecallId]/EinsatzClient';
import { navigationHref } from '../common/hotkeyNavigation';
import { checkConnectivityNow } from '../lib/connectivity';
import {
  FirecallContext,
  LAST_FIRECALL_SERVER_TIMEOUT_MS,
  useLastFirecall,
  useLastOrSelectedFirecall,
} from './useFirecall';

function snapshot(id: string, fromCache: boolean, changed = true): FakeSnapshot {
  return {
    empty: false,
    docs: [{ id, data: () => ({ name: id }) }],
    metadata: { fromCache },
    docChanges: () => (changed ? [{}] : []),
  };
}

function emit(value: FakeSnapshot) {
  const listener = mocks.listeners[mocks.listeners.length - 1];
  // Like the SDK: a pure metadata change is reported only on request.
  if (value.docChanges().length === 0 && !listener.includeMetadataChanges) return;
  act(() => {
    listener.next(value);
  });
}

async function setReachable(reachable: boolean) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      reachable
        ? Promise.resolve({ status: 204 })
        : Promise.reject(new TypeError('Failed to fetch')),
    ),
  );
  await act(async () => {
    await checkConnectivityNow();
  });
}

beforeEach(async () => {
  vi.useFakeTimers();
  mocks.listeners.length = 0;
  mocks.pathname = '/';
  mocks.login = {
    isAuthorized: true,
    hasFirebaseUser: true,
    groups: ['ffnd'],
    offlineAuth: false,
  };
  await setReachable(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function App() {
  const value = useLastOrSelectedFirecall();
  const page = <span data-testid="firecall">{value.firecall?.id}</span>;
  return (
    <FirecallContext.Provider
      value={{
        ...value,
        crewAssignments: [],
        assignVehicle: async () => {},
        updateFunktion: async () => {},
      }}
    >
      <a href={navigationHref({ href: '/tagebuch', section: 'tagebuch' }, value.firecall?.id)}>
        diary
      </a>
      {mocks.pathname.startsWith('/einsatz/') ? <EinsatzClient>{page}</EinsatzClient> : page}
    </FirecallContext.Provider>
  );
}

describe('cold start with a previous firecall in the cache', () => {
  it('does not pin the previous firecall when a menu link is used before the server answers', () => {
    const { rerender } = render(<App />);
    emit(snapshot('previous', true));

    // Tapping a menu link right after the start: the link carries the firecall.
    mocks.pathname = screen.getByText('diary').getAttribute('href')!;
    rerender(<App />);

    emit(snapshot('current', false));
    expect(screen.getByTestId('firecall').textContent).toBe('current');
  });

  it('keeps a firecall that was opened by its address', () => {
    mocks.pathname = '/einsatz/chosen/tagebuch';
    render(<App />);
    emit(snapshot('previous', true));
    emit(snapshot('current', false));
    expect(screen.getByTestId('firecall').textContent).toBe('chosen');
  });
});

describe('useLastFirecall', () => {
  it('waits for the server before showing a cached firecall', () => {
    const { result } = renderHook(() => useLastFirecall());
    emit(snapshot('previous', true));
    expect(result.current.id).toBe('unknown');
    emit(snapshot('current', false));
    expect(result.current.id).toBe('current');
  });

  it('shows the cached firecall once the server confirms it unchanged', () => {
    const { result } = renderHook(() => useLastFirecall());
    emit(snapshot('current', true));
    emit(snapshot('current', false, false));
    expect(result.current.id).toBe('current');
  });

  it('ignores later metadata changes', () => {
    const { result } = renderHook(() => useLastFirecall());
    emit(snapshot('current', false));
    const before = result.current;
    emit(snapshot('current', true, false));
    expect(result.current).toBe(before);
  });

  it('shows the cached firecall at once when offline', async () => {
    await setReachable(false);
    const { result } = renderHook(() => useLastFirecall());
    emit(snapshot('previous', true));
    expect(result.current.id).toBe('previous');
  });

  it('shows the cached firecall at once when the login came from the offline cache', () => {
    mocks.login = { ...mocks.login, offlineAuth: true };
    const { result } = renderHook(() => useLastFirecall());
    emit(snapshot('previous', true));
    expect(result.current.id).toBe('previous');
  });

  it('shows the cached firecall when the connection turns out to be missing', async () => {
    const { result } = renderHook(() => useLastFirecall());
    emit(snapshot('previous', true));
    await setReachable(false);
    expect(result.current.id).toBe('previous');
  });

  it('shows the cached firecall when the server does not answer in time', () => {
    const { result } = renderHook(() => useLastFirecall());
    emit(snapshot('previous', true));
    act(() => {
      vi.advanceTimersByTime(LAST_FIRECALL_SERVER_TIMEOUT_MS);
    });
    expect(result.current.id).toBe('previous');
    emit(snapshot('current', false));
    expect(result.current.id).toBe('current');
  });

  it('shows a cached firecall that arrives after the waiting time', () => {
    const { result } = renderHook(() => useLastFirecall());
    act(() => {
      vi.advanceTimersByTime(LAST_FIRECALL_SERVER_TIMEOUT_MS);
    });
    emit(snapshot('previous', true));
    expect(result.current.id).toBe('previous');
  });

  it('shows the cached firecall when the listener fails', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = renderHook(() => useLastFirecall());
    emit(snapshot('previous', true));
    act(() => {
      mocks.listeners[0].error?.(new Error('denied'));
    });
    expect(result.current.id).toBe('previous');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
