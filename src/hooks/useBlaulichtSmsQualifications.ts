'use client';

import { useEffect, useState } from 'react';
import { loadBlaulichtSmsQualifications } from '../app/groups/einteilungRulesActions';
import type { QualificationCatalog } from '../common/crewProposal/qualificationCatalog';

export type LoadedQualifications = QualificationCatalog & { error?: string };

/**
 * Katalog der Qualifikationen und Empfänger aus den letzten BlaulichtSMS-Alarmen
 * einer Gruppe. `undefined`, solange geladen wird; `error`, wenn BlaulichtSMS
 * nicht erreichbar ist (siehe docs/einteilung-vorschlag.md).
 */
export default function useBlaulichtSmsQualifications(
  groupId: string,
): LoadedQualifications | undefined {
  const [qualifications, setQualifications] = useState<LoadedQualifications>();

  useEffect(() => {
    let cancelled = false;
    loadBlaulichtSmsQualifications(groupId)
      .then((result) => !cancelled && setQualifications(result))
      .catch(
        () =>
          !cancelled &&
          setQualifications({ catalog: [], recipients: [], error: 'unavailable' }),
      );
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  return qualifications;
}
