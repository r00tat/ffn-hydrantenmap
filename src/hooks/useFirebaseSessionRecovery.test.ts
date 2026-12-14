// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  authMock,
  isNativePlatformMock,
  getCurrentUserMock,
  getIdTokenMock,
  nativeSignInMock,
  signInWithCustomTokenMock,
  sessionTokenMock,
  nativeExchangeMock,
  useSessionMock,
  connectivity,
  recordErrorMock,
} = vi.hoisted(() => ({
  authMock: {
    currentUser: null as unknown,
    authStateReady: vi.fn(async () => {}),
  },
  isNativePlatformMock: vi.fn(() => true),
  getCurrentUserMock: vi.fn(),
  getIdTokenMock: vi.fn(),
  nativeSignInMock: vi.fn(async () => {}),
  signInWithCustomTokenMock: vi.fn(async () => {}),
  sessionTokenMock: vi.fn(),
  nativeExchangeMock: vi.fn(),
  useSessionMock: vi.fn(),
  connectivity: {
    offline: false,
    reconnect: new Set<() => void>(),
  },
  recordErrorMock: vi.fn(async () => {}),
}));

vi.mock('../lib/connectivity', () => ({
  isOffline: () => connectivity.offline,
  onReconnect: (cb: () => void) => {
    connectivity.reconnect.add(cb);
    return () => connectivity.reconnect.delete(cb);
  },
}));

vi.mock('../components/firebase/crashlytics', () => ({
  recordError: recordErrorMock,
}));

/** Verbindung zurück: wie `connectivity.ts` alle Zuhörer aufrufen. */
function reconnect() {
  connectivity.offline = false;
  [...connectivity.reconnect].forEach((cb) => cb());
}

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: isNativePlatformMock },
}));

vi.mock('@capacitor-firebase/authentication', () => ({
  FirebaseAuthentication: {
    getCurrentUser: getCurrentUserMock,
    getIdToken: getIdTokenMock,
    signInWithCustomToken: nativeSignInMock,
  },
}));

vi.mock('firebase/auth', () => ({
  signInWithCustomToken: signInWithCustomTokenMock,
}));

vi.mock('../components/firebase/firebase', () => ({ auth: authMock }));

vi.mock('../app/actions/auth', () => ({
  createFirebaseTokenForSession: sessionTokenMock,
  exchangeNativeIdTokenForFirebaseToken: nativeExchangeMock,
}));

vi.mock('next-auth/react', () => ({ useSession: useSessionMock }));

/**
 * Die Unterdrueckung beim Abmelden haengt an einem Modul-Flag, das kein
 * Zuruecksetzen kennt — also holen wir das Modul je Test frisch.
 */
async function loadHook() {
  vi.resetModules();
  return await import('./useFirebaseSessionRecovery');
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  authMock.currentUser = null;
  connectivity.offline = false;
  connectivity.reconnect.clear();
  isNativePlatformMock.mockReturnValue(true);
  useSessionMock.mockReturnValue({ status: 'authenticated' });
  getCurrentUserMock.mockResolvedValue({ user: { uid: 'native-uid' } });
  getIdTokenMock.mockResolvedValue({ token: 'native-id-token' });
  nativeExchangeMock.mockResolvedValue({ token: 'custom-from-native' });
  sessionTokenMock.mockResolvedValue({ token: 'custom-from-session' });
});

describe('useFirebaseSessionRecovery', () => {
  it('meldet den Client mit der nativen Sitzung an', async () => {
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() =>
      expect(signInWithCustomTokenMock).toHaveBeenCalledWith(
        authMock,
        'custom-from-native'
      )
    );
    expect(nativeExchangeMock).toHaveBeenCalledWith('native-id-token');
    // Die native Sitzung steht schon — ein Umweg ueber den Server waere ein
    // zweiter Rundlauf ohne Gewinn.
    expect(sessionTokenMock).not.toHaveBeenCalled();
    expect(nativeSignInMock).not.toHaveBeenCalled();
  });

  it('nutzt die native Sitzung auch ohne gueltiges Cookie', async () => {
    // Genau der Fall, in dem der Weg ueber die Session nicht mehr traegt:
    // das NextAuth-Cookie ist abgelaufen, die native Anmeldung steht noch.
    useSessionMock.mockReturnValue({ status: 'unauthenticated' });
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() =>
      expect(signInWithCustomTokenMock).toHaveBeenCalledWith(
        authMock,
        'custom-from-native'
      )
    );
    expect(sessionTokenMock).not.toHaveBeenCalled();
  });

  it('faellt auf die NextAuth-Session zurueck, wenn nativ nichts liegt', async () => {
    getCurrentUserMock.mockResolvedValue({ user: null });
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() =>
      expect(signInWithCustomTokenMock).toHaveBeenCalledWith(
        authMock,
        'custom-from-session'
      )
    );
    expect(nativeExchangeMock).not.toHaveBeenCalled();
    // Ohne native Sitzung muessen die nativen Dienste (Live-Standort,
    // Radiacode) nachgezogen werden, sonst schreiben sie ohne `request.auth`.
    await waitFor(() =>
      expect(nativeSignInMock).toHaveBeenCalledWith({
        token: 'custom-from-session',
        skipNativeAuth: false,
      })
    );
  });

  it('faellt auf die Session zurueck, wenn der Tausch abgelehnt wird', async () => {
    nativeExchangeMock.mockResolvedValue({ error: 'Invalid token' });
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() =>
      expect(signInWithCustomTokenMock).toHaveBeenCalledWith(
        authMock,
        'custom-from-session'
      )
    );
  });

  it('fragt im Browser gar nicht erst nativ nach', async () => {
    isNativePlatformMock.mockReturnValue(false);
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() => expect(signInWithCustomTokenMock).toHaveBeenCalled());
    expect(getCurrentUserMock).not.toHaveBeenCalled();
    expect(nativeSignInMock).not.toHaveBeenCalled();
  });

  // Monitor im Kiosk-Browser, Login-Seite, Share-Link: kein Cookie und keine
  // App — da gibt es nichts zurückzuholen, und ein Fehler wäre Rauschen.
  it('versucht im Browser ohne Sitzung nichts und meldet keinen Fehler', async () => {
    isNativePlatformMock.mockReturnValue(false);
    useSessionMock.mockReturnValue({ status: 'unauthenticated' });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { useFirebaseSessionRecovery } = await loadHook();
    const { result, rerender } = renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() => expect(authMock.authStateReady).toHaveBeenCalled());
    await Promise.resolve();
    expect(sessionTokenMock).not.toHaveBeenCalled();
    expect(signInWithCustomTokenMock).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();

    // Kommt die Sitzung später, ist der Versuch nicht verbraucht.
    useSessionMock.mockReturnValue({ status: 'authenticated' });
    rerender();
    await waitFor(() =>
      expect(signInWithCustomTokenMock).toHaveBeenCalledWith(
        authMock,
        'custom-from-session'
      )
    );
  });

  it('ruehrt nichts an, wenn der Client schon einen Benutzer hat', async () => {
    authMock.currentUser = { uid: 'already-here' };
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await Promise.resolve();
    expect(getCurrentUserMock).not.toHaveBeenCalled();
    expect(sessionTokenMock).not.toHaveBeenCalled();
    expect(signInWithCustomTokenMock).not.toHaveBeenCalled();
  });

  it('wartet ab, solange NextAuth seinen Zustand noch nicht kennt', async () => {
    useSessionMock.mockReturnValue({ status: 'loading' });
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await Promise.resolve();
    expect(getCurrentUserMock).not.toHaveBeenCalled();
  });

  it('versucht es genau einmal je Seitenaufbau', async () => {
    nativeExchangeMock.mockResolvedValue({ error: 'Invalid token' });
    sessionTokenMock.mockResolvedValue({ error: 'no user id in session' });
    const { useFirebaseSessionRecovery } = await loadHook();
    const { rerender } = renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() => expect(sessionTokenMock).toHaveBeenCalledTimes(1));
    rerender();
    rerender();
    await Promise.resolve();
    expect(sessionTokenMock).toHaveBeenCalledTimes(1);
  });

  it('schweigt, wenn das Abmelden die Wiederherstellung sperrt', async () => {
    const { useFirebaseSessionRecovery, suppressSessionRecovery } =
      await loadHook();
    suppressSessionRecovery();
    renderHook(() => useFirebaseSessionRecovery());

    await Promise.resolve();
    expect(getCurrentUserMock).not.toHaveBeenCalled();
    expect(signInWithCustomTokenMock).not.toHaveBeenCalled();
  });

  it('bleibt gesperrt ueber den Reload, den das Abmelden ausloest', async () => {
    // `fbSignOut` schliesst mit `window.location.assign('/login')` ab. Damit
    // faellt das Modul samt seiner Sperre weg — und der Hook lief auf der
    // neuen Seite sofort wieder an. Steht eine native Sitzung, holt er den
    // gerade Abgemeldeten daraus zurueck.
    const { suppressSessionRecovery } = await loadHook();
    suppressSessionRecovery();

    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await Promise.resolve();
    expect(getCurrentUserMock).not.toHaveBeenCalled();
    expect(signInWithCustomTokenMock).not.toHaveBeenCalled();
  });

  it('bleibt auch ueber einen App-Neustart hinweg gesperrt', async () => {
    // Der Fall, den der Reload allein nicht abdeckt: scheitert der native
    // `signOut`, ueberlebt die Firebase-Sitzung im nativen SDK das Abmelden.
    // Ohne dauerhafte Sperre brauchte es dann nur einen Neustart, und die
    // Bruecke meldet den Benutzer wieder an.
    const { suppressSessionRecovery } = await loadHook();
    suppressSessionRecovery();

    // Ein Neustart nimmt die Sitzungsablage mit, den dauerhaften Speicher
    // nicht.
    window.sessionStorage.clear();

    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await Promise.resolve();
    expect(getCurrentUserMock).not.toHaveBeenCalled();
  });

  it('hebt die Sperre beim naechsten erfolgreichen Login wieder auf', async () => {
    const first = await loadHook();
    first.suppressSessionRecovery();
    first.clearSessionRecoverySuppression();

    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() =>
      expect(signInWithCustomTokenMock).toHaveBeenCalledWith(
        authMock,
        'custom-from-native'
      )
    );
  });

  it('arbeitet weiter, wenn der Browserspeicher jeden Zugriff verweigert', async () => {
    // Privater Modus, geloeschte Site-Daten: `localStorage` wirft dann schon
    // beim Lesen. Die Sperre ist dann nur so gut wie das Modul-Flag, aber die
    // Wiederherstellung darf daran nicht scheitern.
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('storage disabled');
      });
    const getItem = vi
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('storage disabled');
      });
    try {
      const { useFirebaseSessionRecovery } = await loadHook();
      renderHook(() => useFirebaseSessionRecovery());

      await waitFor(() => expect(signInWithCustomTokenMock).toHaveBeenCalled());
    } finally {
      setItem.mockRestore();
      getItem.mockRestore();
    }
  });
  // Kaltstart der Android-App ohne Netz: Der Tausch gegen ein Custom Token
  // braucht den Server. Offline wird nicht vergeblich gefragt, sondern beim
  // Reconnect — sonst bliebe die App bis zum nächsten Neuladen ohne Daten.
  it('wartet offline auf die Verbindung und meldet dann an', async () => {
    connectivity.offline = true;
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() => expect(connectivity.reconnect.size).toBe(1));
    expect(nativeExchangeMock).not.toHaveBeenCalled();

    reconnect();
    await waitFor(() =>
      expect(signInWithCustomTokenMock).toHaveBeenCalledWith(
        authMock,
        'custom-from-native'
      )
    );
  });

  it('holt einen Versuch nach, der am Verbindungsabbruch scheiterte', async () => {
    nativeExchangeMock.mockImplementationOnce(async () => {
      connectivity.offline = true;
      throw new TypeError('Failed to fetch');
    });
    sessionTokenMock.mockImplementationOnce(async () => {
      throw new TypeError('Failed to fetch');
    });
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() => expect(connectivity.reconnect.size).toBe(1));
    expect(signInWithCustomTokenMock).not.toHaveBeenCalled();

    reconnect();
    await waitFor(() =>
      expect(signInWithCustomTokenMock).toHaveBeenCalledWith(
        authMock,
        'custom-from-native'
      )
    );
  });

  it('verliert den wartenden Versuch nicht, wenn NextAuth den Status wechselt', async () => {
    connectivity.offline = true;
    useSessionMock.mockReturnValue({ status: 'unauthenticated' });
    const { useFirebaseSessionRecovery } = await loadHook();
    const { rerender } = renderHook(() => useFirebaseSessionRecovery());
    await waitFor(() => expect(connectivity.reconnect.size).toBe(1));

    useSessionMock.mockReturnValue({ status: 'authenticated' });
    rerender();
    expect(connectivity.reconnect.size).toBe(1);

    reconnect();
    await waitFor(() => expect(signInWithCustomTokenMock).toHaveBeenCalled());
  });

  it('meldet den wartenden Versuch beim Abbau ab', async () => {
    connectivity.offline = true;
    const { useFirebaseSessionRecovery } = await loadHook();
    const { unmount } = renderHook(() => useFirebaseSessionRecovery());
    await waitFor(() => expect(connectivity.reconnect.size).toBe(1));
    unmount();
    expect(connectivity.reconnect.size).toBe(0);
  });

  // Ob die WebView ihre Anmeldung bei einem normalen Neustart verliert, ist an
  // keinem Gerät belegt. Die Meldung macht es im Betrieb zählbar.
  it('meldet in der App eine WebView ohne Benutzer an Crashlytics', async () => {
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() => expect(recordErrorMock).toHaveBeenCalledTimes(1));
    expect(recordErrorMock).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ offline: false })
    );
  });

  it('meldet im Browser nichts an Crashlytics', async () => {
    isNativePlatformMock.mockReturnValue(false);
    const { useFirebaseSessionRecovery } = await loadHook();
    renderHook(() => useFirebaseSessionRecovery());

    await waitFor(() => expect(sessionTokenMock).toHaveBeenCalled());
    expect(recordErrorMock).not.toHaveBeenCalled();
  });
});
