'use client';

import { useEffect, useState } from 'react';
import { loadCrewQualifications } from '../app/blaulicht-sms/crewQualificationsAction';
import type { CrewAssignment, CrewQualification } from '../components/firebase/firestore';

/**
 * Kürzel aus BlaulichtSMS für Besatzungseinträge ohne gespeicherte Kürzel,
 * je Name (`recipientQualifications.ts`). Fragt nur, wenn sich die Namen
 * ohne Kürzel ändern; offline oder bei einem Fehler bleibt es leer.
 */
export default function useCrewQualifications(
  firecallId: string | undefined,
  assignments: readonly CrewAssignment[],
): Record<string, CrewQualification[]> {
  const missingKey = [
    ...new Set(assignments.filter((a) => !a.qualifications?.length).map((a) => a.name)),
  ]
    .sort()
    .join('\n');
  const [loaded, setLoaded] = useState<{ key: string; byName: Record<string, CrewQualification[]> }>();
  const key = `${firecallId ?? ''}|${missingKey}`;

  useEffect(() => {
    if (!firecallId || !missingKey) return;
    let cancelled = false;
    loadCrewQualifications({ firecallId, names: missingKey.split('\n') })
      .then((byName) => {
        if (!cancelled) setLoaded({ key: `${firecallId}|${missingKey}`, byName });
      })
      .catch((err) => console.warn('useCrewQualifications failed', err));
    return () => {
      cancelled = true;
    };
  }, [firecallId, missingKey]);

  return loaded?.key === key ? loaded.byName : EMPTY;
}

const EMPTY: Record<string, CrewQualification[]> = {};
