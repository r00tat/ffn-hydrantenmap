// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  openMonitorSession: vi.fn(),
  signInWithCustomToken: vi.fn(async () => ({})),
  setPersistence: vi.fn(async () => undefined),
  onSnapshot: vi.fn(),
  login: {
    current: {
      isAuthLoading: false,
      uid: undefined as string | undefined,
      isAdmin: false,
      groups: [] as string[],
    },
  },
}));

vi.mock('../../app/actions/monitorSession', () => ({
  openMonitorSession: mocks.openMonitorSession,
}));
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => mocks.login.current,
}));
vi.mock('firebase/auth', () => ({
  getAuth: () => ({ name: 'auth' }),
  inMemoryPersistence: { type: 'NONE' },
  setPersistence: mocks.setPersistence,
  signInWithCustomToken: mocks.signInWithCustomToken,
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join('/') }),
  onSnapshot: mocks.onSnapshot,
}));
vi.mock('../firebase/firebase', () => ({ firestore: {} }));

import useMonitorSession from './useMonitorSession';

const TOKEN = 'a'.repeat(32);

const session = (config: Record<string, unknown> = { view: 'map' }) => ({
  ok: true,
  name: 'Halle',
  groupId: 'ffnd',
  monitorUid: 'monitor-uid',
  firecallId: 'call-1',
  config,
  home: [47.9, 16.8],
  firebaseToken: 'firebase-token',
});

type SnapshotListener = (snap: { data: () => unknown }) => void;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.login.current = {
    isAuthLoading: false,
    uid: undefined,
    isAdmin: false,
    groups: [],
  };
  mocks.onSnapshot.mockImplementation(() => () => undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useMonitorSession', () => {
  it('hält die Anmeldung des Monitors nur im Tab, damit sich zwei Monitore im selben Fenster nicht abmelden', async () => {
    mocks.openMonitorSession.mockResolvedValue(session());
    const { result } = renderHook(() => useMonitorSession(TOKEN));
    await waitFor(() => expect(result.current.ready).toBe(true));

    expect(mocks.setPersistence).toHaveBeenCalledWith({ name: 'auth' }, { type: 'NONE' });
    expect(mocks.setPersistence.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.signInWithCustomToken.mock.invocationCallOrder[0],
    );
  });

  it('lässt die Anmeldung eines Mitglieds in der Vorschau unangetastet', async () => {
    mocks.login.current = {
      isAuthLoading: false,
      uid: 'member',
      isAdmin: false,
      groups: ['ffnd'],
    };
    mocks.openMonitorSession.mockResolvedValue(session());
    const { result } = renderHook(() => useMonitorSession(TOKEN));
    await waitFor(() => expect(result.current.mode).toBe('preview'));

    expect(mocks.setPersistence).not.toHaveBeenCalled();
    expect(mocks.signInWithCustomToken).not.toHaveBeenCalled();
  });

  it('übernimmt eine geänderte Konfiguration sofort statt erst beim nächsten Abruf', async () => {
    let listener: SnapshotListener | undefined;
    mocks.onSnapshot.mockImplementation((_ref: unknown, next: SnapshotListener) => {
      listener = next;
      return () => undefined;
    });
    mocks.openMonitorSession.mockResolvedValue(session({ view: 'map' }));
    const { result } = renderHook(() => useMonitorSession(TOKEN));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await waitFor(() => expect(listener).toBeDefined());

    // Erster Stand des Listeners: nichts Neues, kein zusätzlicher Abruf.
    const callsBefore = mocks.openMonitorSession.mock.calls.length;
    act(() => listener!({ data: () => ({ config: { view: 'map' } }) }));
    expect(mocks.openMonitorSession.mock.calls.length).toBe(callsBefore);

    // Nur `lastSeenAt` geändert: auch kein Abruf.
    act(() => listener!({ data: () => ({ config: { view: 'map' }, lastSeenAt: 5 }) }));
    expect(mocks.openMonitorSession.mock.calls.length).toBe(callsBefore);

    mocks.openMonitorSession.mockResolvedValue(session({ view: 'details' }));
    act(() => listener!({ data: () => ({ config: { view: 'details' } }) }));
    await waitFor(() => expect(result.current.session?.config).toEqual({ view: 'details' }));
  });

  it('bleibt beim Abruf, wenn die Regeln das Lesen des Links nicht erlauben', async () => {
    mocks.onSnapshot.mockImplementation(
      (_ref: unknown, _next: unknown, error: (err: Error) => void) => {
        error(new Error('Missing or insufficient permissions.'));
        return () => undefined;
      },
    );
    mocks.openMonitorSession.mockResolvedValue(session());
    const { result } = renderHook(() => useMonitorSession(TOKEN));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.failure).toBeUndefined();
  });
});
