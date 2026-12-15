import 'server-only';

import { EINTEILUNG_DOC_ID } from '../../common/crewProposal/einteilungRules';
import { FAHRTENBUCH_PERSON_COLLECTION_ID } from '../../common/fahrtenbuch';
import { GROUP_CONFIG_COLLECTION_ID } from '../../common/groupStammdaten';
import type { FirecallCrewSample } from '../../common/crewProposal/firecallSamples';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_CREW_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  GROUP_COLLECTION_ID,
  type CrewAssignment,
  type Firecall,
  type FirecallItem,
} from '../../components/firebase/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '../firebase/admin';

/** Firestore-Zugriff der Einteilungsregeln, getrennt von den Actions. */
export function einteilungRulesRef(groupId: string) {
  return firestore
    .collection(GROUP_COLLECTION_ID)
    .doc(groupId)
    .collection(GROUP_CONFIG_COLLECTION_ID)
    .doc(EINTEILUNG_DOC_ID);
}

export function personDocRef(groupId: string, personId: string) {
  return firestore
    .collection(GROUP_COLLECTION_ID)
    .doc(groupId)
    .collection(FAHRTENBUCH_PERSON_COLLECTION_ID)
    .doc(personId);
}

export function newBatch() {
  return firestore.batch();
}

/** So viele Einsätze werden gelesen, um genug mit Einteilung zu finden. */
const FIRECALL_SCAN_LIMIT = 40;

/**
 * Die jüngsten Einsätze der Gruppe mit Einteilung, für den Testlauf der
 * Regeln: Personen der Einteilung samt gespeicherten Kürzeln und die Namen
 * der Fahrzeuge. Einsätze ohne Einteilung fallen weg.
 */
export async function loadFirecallCrewSamples(
  groupId: string,
  limit: number,
): Promise<FirecallCrewSample[]> {
  const snapshot = await firestore
    .collection(FIRECALL_COLLECTION_ID)
    .where('group', '==', groupId)
    .orderBy('date', 'desc')
    .limit(FIRECALL_SCAN_LIMIT)
    .get();
  const firecalls = snapshot.docs
    .map((doc) => ({ id: doc.id, ...(doc.data() as Firecall) }))
    .filter((f) => f.deleted !== true);

  const samples = await Promise.all(
    firecalls.map(async (firecall): Promise<FirecallCrewSample | undefined> => {
      const ref = firestore.collection(FIRECALL_COLLECTION_ID).doc(firecall.id);
      const [crewSnap, vehicleSnap] = await Promise.all([
        ref.collection(FIRECALL_CREW_COLLECTION_ID).get(),
        ref.collection(FIRECALL_ITEMS_COLLECTION_ID).where('type', '==', 'vehicle').get(),
      ]);
      const crew = crewSnap.docs.map((doc) => {
        const a = doc.data() as CrewAssignment;
        return {
          recipientId: a.recipientId ?? '',
          name: a.name ?? '',
          shortForms: (a.qualifications ?? []).map((q) => q.shortForm).filter(Boolean),
        };
      });
      const vehicleNames = [
        ...new Set(
          vehicleSnap.docs
            .map((doc) => doc.data() as FirecallItem)
            .filter((v) => v.deleted !== true && !!v.name)
            .map((v) => v.name),
        ),
      ];
      // Ohne Einteilung zählt ein Einsatz noch für seine Fahrzeuge: Ein Alarm
      // im Testlauf findet über `alarmIds` die Fahrzeuge seines Einsatzes.
      if (crewSnap.empty && !vehicleNames.length) return undefined;
      const alarmIds = [
        ...new Set([...(firecall.blaulichtSmsAlarmIds ?? []), firecall.blaulichtSmsAlarmId]),
      ].filter((id): id is string => !!id);
      return {
        firecallId: firecall.id,
        date: firecall.date ?? '',
        name: firecall.name ?? '',
        alarmText: firecall.description || firecall.name || '',
        ...(typeof firecall.lat === 'number' && typeof firecall.lng === 'number'
          ? { position: { lat: firecall.lat, lng: firecall.lng } }
          : {}),
        ...(alarmIds.length ? { alarmIds } : {}),
        crew: crew.filter((c) => c.name),
        vehicleNames,
      };
    }),
  );
  return samples.filter((s): s is FirecallCrewSample => !!s).slice(0, limit);
}

/** Feldwert zum Entfernen eines Felds beim Zusammenführen. */
export function deleteField() {
  return FieldValue.delete();
}
