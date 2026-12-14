'use client';

import { getAuth, inMemoryPersistence, setPersistence, signInWithCustomToken } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { openMonitorSession } from '../../app/actions/monitorSession';
import { MONITOR_LINK_COLLECTION_ID } from '../../common/monitorLink';
import { firestore } from '../firebase/firebase';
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

/** Was am Link-Dokument eine neue Sitzung verlangt; `lastSeenAt` & Co. nicht. */
function linkChangeKey(data: unknown): string {
  const link = (data ?? {}) as { config?: unknown; disabled?: unknown };
  return JSON.stringify([link.config ?? null, link.disabled ?? null]);
}

/**
 * Hält die Sitzung eines Monitors: fragt alle 30 Sekunden nach dem aktuellen
 * Einsatz und meldet den Monitor-Benutzer neu an, sobald sich der Einsatz
 * ändert (neue Claims) oder das Custom Token alt wird.
 *
 * Eine geänderte Konfiguration kommt zusätzlich sofort: ein Listener auf das
 * Link-Dokument stößt den Abruf an, sobald sich `config` oder `disabled`
 * ändern. Den Abruf ersetzt er nicht — der Wechsel des Einsatzes steht nicht
 * am Link, und ohne Leserecht (Regeln noch nicht ausgerollt, Vorschau ohne
 * `gruppe.manage`) bleibt es beim Takt von 30 Sekunden.
 */
export default function useMonitorSession(token: string): MonitorSessionState {
  const login = useFirebaseLogin();
  const loginRef = useRef(login);
  useEffect(() => {
    loginRef.current = login;
  }, [login]);
  const [state, setState] = useState<MonitorSessionState>({ ready: false });
  /** Fragt sofort nach, statt auf den nächsten Takt zu warten. */
  const refreshRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let rerun = false;
    // Für welchen Einsatz (null = keiner) und wann der Monitor sich zuletzt
    // angemeldet hat.
    let signedInFor: string | null | undefined;
    let signedInAt = 0;

    const schedule = (ms: number) => {
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(run, ms);
    };

    // Nie zwei Abrufe gleichzeitig: Kommt der Anstoß des Listeners mitten in
    // einen laufenden Abruf, folgt direkt danach ein weiterer.
    async function run() {
      if (running) {
        rerun = true;
        return;
      }
      running = true;
      try {
        await tick();
      } finally {
        running = false;
      }
      if (rerun && !stopped) {
        rerun = false;
        void run();
      }
    }
    refreshRef.current = () => {
      clearTimeout(timer);
      void run();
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

        let mode = monitorAuthMode(currentLogin, result.groupId, result.monitorUid);
        const firecallKey = result.firecallId ?? null;
        const needsSignIn =
          mode === 'signIn' ||
          (mode === 'monitor' &&
            (signedInFor !== firecallKey || Date.now() - signedInAt > SIGN_IN_MAX_AGE_MS));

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
          // Die Anmeldung des Monitors gilt nur in diesem Tab. Mit der
          // Vorgabe (IndexedDB) teilen sich alle Tabs der Origin ein Konto:
          // Zwei Monitor-Links im selben Fenster meldeten sich gegenseitig
          // ab, und die Listener liefen kurz mit dem falschen Konto gegen
          // die Regeln. Nur hier, nie in der Vorschau — die Anmeldung eines
          // Mitglieds bleibt, wie sie ist.
          await setPersistence(getAuth(), inMemoryPersistence);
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

    void run();
    return () => {
      stopped = true;
      clearTimeout(timer);
      refreshRef.current = () => undefined;
    };
  }, [token]);

  const { ready, mode } = state;
  useEffect(() => {
    if (!ready) return;
    let lastKey: string | undefined;
    return onSnapshot(
      doc(firestore, MONITOR_LINK_COLLECTION_ID, token),
      (snapshot) => {
        const key = linkChangeKey(snapshot.data());
        const changed = lastKey !== undefined && key !== lastKey;
        lastKey = key;
        if (changed) refreshRef.current();
      },
      // Ohne Leserecht bleibt es beim Abruf alle 30 Sekunden.
      () => undefined,
    );
  }, [token, ready, mode]);

  return state;
}
