import 'server-only';

import {
  collectConfirmedPersons,
  collectHiddenRecipients,
  planCrewSync,
  type CrewAlarm,
} from '../../common/crewMerge';
import {
  qualificationsByName,
  type AlarmWithRecipients,
} from '../../common/crewProposal/recipientQualifications';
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
 * Einträge ohne gespeicherte Qualifikationen (älterer Einsatz, Alarm nicht
 * mehr in der Liste, von Hand nachgetragen) bekommen sie über den Namen aus
 * `qualificationSource`, dem aktuellen BlaulichtSMS-Stand der Gruppe — wie
 * die Einteilung sie anzeigt (`recipientQualifications.ts`). Gespeichert,
 * damit auch der Monitor sie sieht, der BlaulichtSMS nicht selbst fragt.
 *
 * @returns die Zahl der Schreibvorgänge
 */
export async function syncCrewFromAlarms(
  firecallId: string,
  alarms: CrewAlarm[],
  editor: string,
  hiddenNames: readonly string[] = [],
  qualificationSource: readonly AlarmWithRecipients[] = [],
): Promise<number> {
  const persons = collectConfirmedPersons(alarms);
  const hidden = collectHiddenRecipients(alarms, hiddenNames);
  if (
    persons.length === 0 &&
    hidden.ids.size === 0 &&
    hidden.keys.size === 0 &&
    qualificationSource.length === 0
  ) {
    return 0;
  }

  const crew = firestore
    .collection(FIRECALL_COLLECTION_ID)
    .doc(firecallId)
    .collection(FIRECALL_CREW_COLLECTION_ID);

  return firestore.runTransaction(async (tx) => {
    const snapshot = await tx.get(crew);
    const entries = snapshot.docs.map((d) => ({ id: d.id, data: d.data() as CrewAssignment }));
    const plan = planCrewSync(entries, persons, hidden);
    addMissingQualifications(plan, entries, qualificationSource);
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
        participationMessage: person.participationMessage,
        estimatedArrival: person.estimatedArrival,
        updatedAt: now,
        updatedBy: editor,
      });
    }
    return plan.updates.length + plan.deleteIds.length + plan.create.length;
  });
}

/**
 * Ergänzt im Plan die Qualifikationen der Einträge, die keine haben und auch
 * aus dem Alarm keine bekommen. Gelöschte Einträge bleiben außen vor.
 */
function addMissingQualifications(
  plan: ReturnType<typeof planCrewSync>,
  entries: readonly { id: string; data: CrewAssignment }[],
  source: readonly AlarmWithRecipients[],
) {
  if (source.length === 0) return;
  const deleted = new Set(plan.deleteIds);
  const updates = new Map(plan.updates.map((u) => [u.id, u]));
  const missing = entries.filter(
    ({ id, data }) =>
      !deleted.has(id) &&
      !data.qualifications?.length &&
      !updates.get(id)?.changes.qualifications?.length,
  );
  if (missing.length === 0) return;
  const byName = qualificationsByName(
    source,
    missing.map(({ data }) => data.name),
  );
  for (const { id, data } of missing) {
    const qualifications = byName[data.name];
    if (!qualifications) continue;
    const update = updates.get(id);
    if (update) {
      update.changes.qualifications = qualifications;
    } else {
      const created = { id, changes: { qualifications } };
      plan.updates.push(created);
      updates.set(id, created);
    }
  }
}
