import 'server-only';

import {
  collectConfirmedPersons,
  collectHiddenRecipients,
  planCrewSync,
  type CrewAlarm,
} from '../../common/crewMerge';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_CREW_COLLECTION_ID,
  type CrewAssignment,
  type CrewFunktion,
} from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';

/**
 * Übernimmt die Zusagen der Alarme in die Besatzung eines Einsatzes — das
 * Gegenstück zu `syncFromAlarms` im Browser, für den Monitor, der selbst nicht
 * schreiben darf (docs/einteilung-vorschlag.md, „Wie oft die Zusagen kommen").
 *
 * In einer Transaktion: Gleichen zwei Monitore oder zwei Instanzen zugleich
 * ab, wiederholt Firestore die zweite, und sie sieht die Einträge der ersten —
 * so entsteht kein Duplikat. Ohne Änderung wird nichts geschrieben.
 *
 * @returns die Zahl der Schreibvorgänge
 */
export async function syncCrewFromAlarms(
  firecallId: string,
  alarms: CrewAlarm[],
  editor: string,
  hiddenNames: readonly string[] = [],
): Promise<number> {
  const persons = collectConfirmedPersons(alarms);
  const hidden = collectHiddenRecipients(alarms, hiddenNames);
  if (persons.length === 0 && hidden.ids.size === 0 && hidden.keys.size === 0) return 0;

  const crew = firestore
    .collection(FIRECALL_COLLECTION_ID)
    .doc(firecallId)
    .collection(FIRECALL_CREW_COLLECTION_ID);

  return firestore.runTransaction(async (tx) => {
    const snapshot = await tx.get(crew);
    const plan = planCrewSync(
      snapshot.docs.map((d) => ({ id: d.id, data: d.data() as CrewAssignment })),
      persons,
      hidden,
    );
    const now = new Date().toISOString();
    for (const { id, changes } of plan.updates) {
      tx.update(crew.doc(id), { ...changes, updatedAt: now, updatedBy: editor });
    }
    for (const id of plan.deleteIds) {
      tx.delete(crew.doc(id));
    }
    for (const person of plan.create) {
      tx.create(crew.doc(), {
        recipientId: person.id,
        name: person.name,
        vehicleId: null,
        vehicleName: '',
        funktion: 'Feuerwehrmann' as CrewFunktion,
        source: 'alarm' as const,
        qualifications: person.qualifications,
        updatedAt: now,
        updatedBy: editor,
      });
    }
    return plan.updates.length + plan.deleteIds.length + plan.create.length;
  });
}
