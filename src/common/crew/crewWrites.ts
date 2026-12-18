import { doc, writeBatch } from 'firebase/firestore';
import { firestore } from '../../components/firebase/firebase';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_CREW_COLLECTION_ID,
  type CrewAssignment,
  type CrewFunktion,
} from '../../components/firebase/firestore';
import { commitBatchLocal, updateDocLocal } from '../../lib/firestoreClient';
import { DEFAULT_CREW_FUNKTION } from '../crewFunktionen';

/**
 * Schreibwege der Fahrzeugeinteilung mit dem Einsatz als Parameter
 * (docs/startbildschirm.md, „Zusagen-Widget"). `useCrewAssignments` nutzt sie
 * für den gewählten Einsatz, der Handler des Zusagen-Widgets für den Einsatz,
 * den der Auftrag nennt — der muss nicht der in der App gewählte sein.
 *
 * Geschrieben wird lokal (`commitBatchLocal`, `updateDocLocal`): Die Aufrufe
 * kehren sofort zurück und gehen offline beim Reconnect hinaus.
 */

export interface AssignmentChange {
  vehicleId: string | null;
  vehicleName: string;
  funktion: CrewFunktion;
}

export interface AssignmentWrite {
  id: string;
  change: AssignmentChange;
}

/**
 * Ergebnis von `applyAssignmentChanges`: wie viele Zuordnungen geschrieben
 * wurden und ob der Server alle Batches bestätigt hat. `confirmed` lehnt nie
 * ab (`false` nach einer Ablehnung) und bleibt offline offen bis zum
 * Reconnect; ohne Änderung ist es sofort `true`.
 */
export interface AppliedAssignments {
  count: number;
  confirmed: Promise<boolean>;
}

/** Firestore lässt höchstens 500 Schreibvorgänge je Batch zu. */
const BATCH_LIMIT = 499;

/** Fahrzeug abnehmen heißt auch: keine Funktion mehr (wie in der Einteilung). */
export const UNASSIGNED: AssignmentChange = {
  vehicleId: null,
  vehicleName: '',
  funktion: DEFAULT_CREW_FUNKTION,
};

function isValidFirecall(firecallId: string | undefined): firecallId is string {
  return !!firecallId && firecallId !== 'unknown';
}

function crewDoc(firecallId: string, id: string) {
  return doc(firestore, FIRECALL_COLLECTION_ID, firecallId, FIRECALL_CREW_COLLECTION_ID, id);
}

function differs(current: CrewAssignment | undefined, change: AssignmentChange): boolean {
  return (
    !current ||
    current.vehicleId !== change.vehicleId ||
    current.vehicleName !== change.vehicleName ||
    current.funktion !== change.funktion
  );
}

/**
 * Schreibt mehrere Zuordnungen in Batches — die Einteilung erscheint auf
 * einmal statt Person für Person. Mit `current` (Stand der Besatzung) fallen
 * Änderungen weg, die nichts ändern. Gibt die Zahl der geschriebenen und
 * die Bestätigung des Servers zurück — wer nicht warten muss, lässt sie liegen.
 */
export function applyAssignmentChanges(
  firecallId: string,
  current: readonly CrewAssignment[] | undefined,
  changes: readonly AssignmentWrite[],
  editor: string,
): AppliedAssignments {
  const nothing: AppliedAssignments = { count: 0, confirmed: Promise.resolve(true) };
  if (!isValidFirecall(firecallId)) return nothing;
  const byId = current ? new Map(current.map((c) => [c.id, c])) : undefined;
  const effective = byId ? changes.filter((c) => differs(byId.get(c.id), c.change)) : changes;
  if (effective.length === 0) return nothing;
  const updatedAt = new Date().toISOString();
  const commits: Promise<boolean>[] = [];
  for (let i = 0; i < effective.length; i += BATCH_LIMIT) {
    const batch = writeBatch(firestore);
    for (const { id, change } of effective.slice(i, i + BATCH_LIMIT)) {
      batch.update(crewDoc(firecallId, id), {
        vehicleId: change.vehicleId,
        vehicleName: change.vehicleName,
        funktion: change.funktion,
        updatedAt,
        updatedBy: editor,
      });
    }
    commits.push(commitBatchLocal(batch, 'Einteilung'));
  }
  return {
    count: effective.length,
    confirmed: Promise.all(commits).then((results) => results.every(Boolean)),
  };
}

/** Ändert einzelne Felder einer Zuordnung (Fahrzeug, Funktion oder beides). */
export function writeAssignment(
  firecallId: string,
  assignmentId: string,
  patch: Partial<AssignmentChange>,
  editor: string,
): void {
  if (!isValidFirecall(firecallId)) return;
  updateDocLocal(crewDoc(firecallId, assignmentId), {
    ...patch,
    updatedAt: new Date().toISOString(),
    updatedBy: editor,
  });
}

/**
 * Person auf ein Fahrzeug mit Funktion — oder ohne Fahrzeug (`vehicle`
 * fehlt), dann auch ohne Funktion. Ohne Funktion gilt die Vorgabe (FM).
 */
export function planAssign(
  personId: string,
  vehicle: { id: string; name: string } | undefined,
  funktion: string | undefined,
): AssignmentWrite {
  return {
    id: personId,
    change: vehicle
      ? { vehicleId: vehicle.id, vehicleName: vehicle.name, funktion: funktion || DEFAULT_CREW_FUNKTION }
      : UNASSIGNED,
  };
}

/**
 * Besetzt ein Fahrzeug nach einer abgehakten Liste: Wer abgehakt ist und
 * noch nicht drauf sitzt, kommt dazu — von einem anderen Fahrzeug verschoben,
 * mit seiner Funktion wie beim Ziehen in der Einteilung. Wer drauf saß und
 * nicht mehr abgehakt ist, wird abgenommen (ohne Funktion). Unbekannte IDs
 * werden übergangen.
 *
 * Abgenommen wird nur, wer in der Liste **zu sehen war** (`shownIds`): Das
 * Widget zeigt nur einen Teil der Besatzung (gekürzt, womöglich veraltet),
 * und wer dort fehlte, konnte gar nicht abgehakt bleiben. Fehlt `shownIds`,
 * nimmt der Auftrag niemanden ab, er setzt nur dazu und verschiebt.
 */
export function planSetVehicle(
  current: readonly CrewAssignment[],
  vehicle: { id: string; name: string },
  personIds: readonly string[],
  shownIds?: readonly string[],
): AssignmentWrite[] {
  const wanted = new Set(personIds);
  const shown = new Set(shownIds ?? []);
  const writes: AssignmentWrite[] = [];
  for (const person of current) {
    if (!person.id) continue;
    const onVehicle = person.vehicleId === vehicle.id;
    if (wanted.has(person.id) && !onVehicle) {
      writes.push({
        id: person.id,
        change: {
          vehicleId: vehicle.id,
          vehicleName: vehicle.name,
          funktion: person.funktion || DEFAULT_CREW_FUNKTION,
        },
      });
    } else if (!wanted.has(person.id) && onVehicle && shown.has(person.id)) {
      writes.push({ id: person.id, change: UNASSIGNED });
    }
  }
  return writes;
}
