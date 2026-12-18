'use client';

import { useEffect } from 'react';
import { useLastFirecall } from '../../hooks/useFirecall';
import {
  toEinsatzWidgetSnapshot,
  updateEinsatzWidget,
} from '../../lib/nativeHomeScreen';

/**
 * Hält das Einsatz-Widget der Android-App aktuell, solange die App offen ist.
 *
 * Bewusst der **jüngste** Einsatz der Gruppen (`useLastFirecall`) und nicht
 * der in der App gewählte: Das Widget beantwortet „was läuft gerade", auch
 * wenn jemand nebenbei einen alten Einsatz nachbearbeitet. Dieselbe Abfrage
 * wie im `FirecallProvider` — Firestore führt beide auf einem Kanal.
 *
 * Bei geschlossener App aktualisiert sich das Widget selbst aus Firestore
 * (`EinsatzWidgetRefresher.kt`). Im Browser und ohne Plugin ein No-op.
 */
export default function EinsatzWidgetSync() {
  const firecall = useLastFirecall();
  const firestoreDb = process.env.NEXT_PUBLIC_FIRESTORE_DB || '';

  useEffect(() => {
    const snapshot = toEinsatzWidgetSnapshot(firecall, firestoreDb);
    if (!snapshot) return;
    updateEinsatzWidget(snapshot).catch((error: unknown) => {
      console.warn('Einsatz-Widget konnte nicht aktualisiert werden', error);
    });
  }, [firecall, firestoreDb]);

  return null;
}
