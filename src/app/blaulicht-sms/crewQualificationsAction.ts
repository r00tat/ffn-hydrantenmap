'use server';
import 'server-only';

import type { CrewQualification } from '../../components/firebase/firestore';
import { qualificationsByName } from '../../common/crewProposal/recipientQualifications';
import { fetchBlaulichtSmsAlarmsCached } from '../../server/blaulichtsms/alarmCache';
import { actionUserAuthorizedForFirecall } from '../auth';

/** Mehr Personen hat keine Besatzung; schützt vor beliebig großen Anfragen. */
const MAX_NAMES = 300;

/**
 * Kürzel aus BlaulichtSMS für Besatzungseinträge ohne gespeicherte Kürzel
 * (`recipientQualifications.ts`). Wer den Einsatz sehen darf, sieht auch
 * dessen Besatzung samt Kürzeln; geliefert wird nur für die angefragten
 * Namen, nicht die ganze Empfängerliste der Gruppe.
 */
export async function loadCrewQualifications(request: {
  firecallId: string;
  names: string[];
}): Promise<Record<string, CrewQualification[]>> {
  const firecall = await actionUserAuthorizedForFirecall(request.firecallId);
  const names = request.names.filter((n) => typeof n === 'string').slice(0, MAX_NAMES);
  if (!names.length || !firecall.group) return {};
  try {
    return qualificationsByName(await fetchBlaulichtSmsAlarmsCached(firecall.group), names);
  } catch (err) {
    console.warn('loadCrewQualifications failed', err);
    return {};
  }
}
