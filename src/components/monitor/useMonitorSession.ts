'use client';

import { getAuth, signInWithCustomToken } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import { openMonitorSession } from '../../app/actions/monitorSession';
import type { MonitorSessionResult } from '../../server/monitor/monitorSession';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { MonitorAuthMode, monitorAuthMode } from './monitorAuthMode';

/** Wie oft der Monitor nach dem aktuellen Einsatz fragt. */
export const MONITOR_POLL_MS = 30 * 1000;
/** Custom Tokens gelten eine Stunde; vorher neu anmelden. */
const SIGN_IN_MAX_AGE_MS = 45 * 60 * 1000;

type SessionOk = Extract<MonitorSessionResult, { ok: true }>;

export interface MonitorSessionState {
  session?: SessionOk;
  mode?: MonitorAuthMode;
  failure?: 'notFound' | 'disabled' | 'error';
  /**
   * Firestore darf erst gelesen werden, wenn das Konto Zugriff auf genau
   * diesen Einsatz hat — sonst scheitern die Listener am alten Claim.
   */
  ready: boolean;
}

/**
 * Hält die Sitzung eines Monitors: fragt alle 30 Sekunden nach dem aktuellen
 * Einsatz und meldet den Monitor-Benutzer neu an, sobald sich der Einsatz
 * ändert (neue Claims) oder das Custom Token alt wird.
 */
export default function useMonitorSession(token: string): MonitorSessionState {
  const login = useFirebaseLogin();
  const loginRef = useRef(login);
  useEffect(() => {
    loginRef.current = login;
  }, [login]);
  const [state, setState] = useState<MonitorSessionState>({ ready: false });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Für welchen Einsatz (null = keiner) und wann der Monitor sich zuletzt
    // angemeldet hat.
    let signedInFor: string | null | undefined;
    let signedInAt = 0;

    const schedule = (ms: number) => {
      if (!stopped) timer = setTimeout(tick, ms);
    };

    async function tick() {
      const currentLogin = loginRef.current;
      if (currentLogin.isAuthLoading) {
        schedule(1000);
        return;
      }
      try {
        let result = await openMonitorSession(token, false);
        if (stopped) return;
        if (!result.ok) {
          setState({ failure: result.reason, ready: false });
          schedule(MONITOR_POLL_MS);
          return;
        }

        let mode = monitorAuthMode(
          currentLogin,
          result.groupId,
          result.monitorUid,
        );
        const firecallKey = result.firecallId ?? null;
        const needsSignIn =
          mode === 'signIn' ||
          (mode === 'monitor' &&
            (signedInFor !== firecallKey ||
              Date.now() - signedInAt > SIGN_IN_MAX_AGE_MS));

        if (needsSignIn) {
          const withToken = await openMonitorSession(token, true);
          if (stopped) return;
          if (!withToken.ok || !withToken.firebaseToken) {
            setState({
              failure: withToken.ok ? 'error' : withToken.reason,
              ready: false,
            });
            schedule(MONITOR_POLL_MS);
            return;
          }
          await signInWithCustomToken(getAuth(), withToken.firebaseToken);
          if (stopped) return;
          result = withToken;
          signedInFor = withToken.firecallId ?? null;
          signedInAt = Date.now();
          mode = 'monitor';
        }

        setState({
          session: result,
          mode,
          ready: mode === 'monitor' || mode === 'preview',
        });
      } catch (err) {
        console.error('monitor session failed', err);
        if (!stopped) {
          setState((prev) => ({ ...prev, failure: 'error' }));
        }
      }
      schedule(MONITOR_POLL_MS);
    }

    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [token]);

  return state;
}
