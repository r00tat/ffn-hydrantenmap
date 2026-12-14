import 'server-only';

import {
  CREW_FUNKTIONEN_DOC_ID,
  CrewFunktionDef,
  resolveCrewFunktionen,
} from '../../common/crewFunktionen';
import { GROUP_CONFIG_COLLECTION_ID } from '../../common/groupStammdaten';
import { GROUP_COLLECTION_ID } from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';

/** Firestore-Zugriff auf die Funktionen einer Gruppe, getrennt von den Actions. */
export function crewFunktionenRef(groupId: string) {
  return firestore
    .collection(GROUP_COLLECTION_ID)
    .doc(groupId)
    .collection(GROUP_CONFIG_COLLECTION_ID)
    .doc(CREW_FUNKTIONEN_DOC_ID);
}

export async function loadCrewFunktionen(groupId: string): Promise<CrewFunktionDef[]> {
  const snapshot = await crewFunktionenRef(groupId).get();
  return resolveCrewFunktionen(snapshot.data());
}
