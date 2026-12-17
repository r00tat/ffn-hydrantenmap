import 'server-only';

import { crewDisplayRules, type CrewDisplayRules } from '../../common/crewProposal/crewDisplay';
import {
  EINTEILUNG_DOC_ID,
  sanitizeEinteilungRules,
} from '../../common/crewProposal/einteilungRules';
import { GROUP_CONFIG_COLLECTION_ID } from '../../common/groupStammdaten';
import { GROUP_COLLECTION_ID } from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';

/**
 * Sitzplätze und ersetzte Funktionen der Gruppe für den Monitor. Ein Fehler
 * ergibt keine Regeln: Die Anzeige verliert dann Details, nicht die Sitzung.
 */
export async function loadCrewDisplayRules(
  groupId: string,
): Promise<CrewDisplayRules | undefined> {
  try {
    const snapshot = await firestore
      .collection(GROUP_COLLECTION_ID)
      .doc(groupId)
      .collection(GROUP_CONFIG_COLLECTION_ID)
      .doc(EINTEILUNG_DOC_ID)
      .get();
    return crewDisplayRules(sanitizeEinteilungRules(snapshot.data()));
  } catch (err) {
    console.warn(`Failed to load crew display rules of "${groupId}":`, err);
    return undefined;
  }
}
