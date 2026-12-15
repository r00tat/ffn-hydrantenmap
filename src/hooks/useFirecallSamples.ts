'use client';

import { useEffect, useState } from 'react';
import { loadFirecallSamples } from '../app/groups/einteilungRulesActions';
import type { FirecallCrewSample } from '../common/crewProposal/firecallSamples';

/**
 * Vergangene Einsätze der Gruppe mit Einteilung, für den Testlauf der
 * Einteilungsregeln. Leer, solange geladen wird oder bei einem Fehler.
 */
export default function useFirecallSamples(groupId: string): FirecallCrewSample[] {
  const [firecalls, setFirecalls] = useState<FirecallCrewSample[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadFirecallSamples(groupId)
      .then((result) => !cancelled && setFirecalls(result.firecalls))
      .catch(() => !cancelled && setFirecalls([]));
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  return firecalls;
}
