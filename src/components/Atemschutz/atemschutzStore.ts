'use client';

import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteField,
  doc,
  type CollectionReference,
} from 'firebase/firestore';
import {
  ATEMSCHUTZ_AUSGABE_COLLECTION_ID,
  ATEMSCHUTZ_FUELLUNG_COLLECTION_ID,
  ATEMSCHUTZ_TRUPP_COLLECTION_ID,
  mitUeberwachungsUid,
  tagebuchVermerk,
  TRUPP_EVENT_FIELDS,
  type TruppEvent,
  type TruppEventInput,
  type AtemschutzAusgabe,
  type AtemschutzFuellung,
  type AtemschutzTrupp,
  type Druckabfrage,
  type TagebuchEreignis,
  type UeberwachungPatch,
} from '../../common/atemschutz';
import {
  addDocLocal,
  deleteDocLocal,
  setDocLocal,
  updateDocLocal,
} from '../../lib/firestoreClient';
import { firestore } from '../firebase/firebase';
import {
  FIRECALL_COLLECTION_ID,
  GROUP_COLLECTION_ID,
} from '../firebase/firestore';

/*
 * Alle Schreibvorgänge hier gehen **lokal** (`addDocLocal` & Co.): Sie stehen
 * sofort im Firestore-Cache, und die Funktionen kehren zurück, ohne auf den
 * Server zu warten. Am Sammelplatz und bei der Atemschutzüberwachung darf
 * kein Dialog an einer fehlenden Verbindung hängen. Die Signaturen bleiben
 * `async`, damit die Aufrufer unverändert `await` schreiben können — das
 * Versprechen erfüllt sich sofort. Ablehnungen beim Synchronisieren meldet die
 * Fehlerliste (`syncErrors.ts`).
 */

/** Wer geschrieben hat und wann — dieselben vier Felder wie überall sonst. */
export interface AtemschutzActor {
  userId: string;
  now: string;
}

function firecallCollection(
  firecallId: string,
  name: string,
): CollectionReference {
  return collection(firestore, FIRECALL_COLLECTION_ID, firecallId, name);
}

/**
 * Das Füllprotokoll liegt unter der **Gruppe**, nicht unter dem Einsatz:
 * Gefüllt wird überwiegend im Feuerwehrhaus, und der Nachweis ist einer über
 * die Flasche, nicht über den Einsatz. Der Einsatzbezug steht als Feld
 * `firecallId` am Dokument.
 */
export function fuellungCollection(groupId: string): CollectionReference {
  return collection(
    firestore,
    GROUP_COLLECTION_ID,
    groupId,
    ATEMSCHUTZ_FUELLUNG_COLLECTION_ID,
  );
}

export function truppCollection(firecallId: string) {
  return firecallCollection(firecallId, ATEMSCHUTZ_TRUPP_COLLECTION_ID);
}

export function ausgabeCollection(firecallId: string) {
  return firecallCollection(firecallId, ATEMSCHUTZ_AUSGABE_COLLECTION_ID);
}

/** Systemfelder beim Anlegen. */
function created(actor: AtemschutzActor) {
  return {
    createdAt: actor.now,
    createdBy: actor.userId,
    updatedAt: actor.now,
    updatedBy: actor.userId,
  };
}

/** Systemfelder beim Ändern. */
function touched(actor: AtemschutzActor) {
  return { updatedAt: actor.now, updatedBy: actor.userId };
}

export type NeueFuellung = Omit<
  AtemschutzFuellung,
  'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'
>;

export async function addFuellung(
  groupId: string,
  data: NeueFuellung,
  actor: AtemschutzActor,
): Promise<string> {
  const ref = addDocLocal(fuellungCollection(groupId), {
    ...data,
    ...created(actor),
  });
  return ref.id;
}

export async function updateFuellung(
  groupId: string,
  fuellungId: string,
  patch: Partial<NeueFuellung>,
  actor: AtemschutzActor,
): Promise<void> {
  updateDocLocal(doc(fuellungCollection(groupId), fuellungId), {
    ...patch,
    ...touched(actor),
  });
}

export async function deleteFuellung(
  groupId: string,
  fuellungId: string,
): Promise<void> {
  deleteDocLocal(doc(fuellungCollection(groupId), fuellungId));
}

export type NeuerTrupp = Omit<
  AtemschutzTrupp,
  'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'
>;

export async function addTrupp(
  firecallId: string,
  data: NeuerTrupp,
  actor: AtemschutzActor,
  /** Given by the watch, which may send its request on two ways. */
  id?: string,
): Promise<string> {
  const trupp = { ...data, ...created(actor) };
  if (id) {
    setDocLocal(doc(truppCollection(firecallId), id), trupp);
    return id;
  }
  return addDocLocal(truppCollection(firecallId), trupp).id;
}

export async function updateTrupp(
  firecallId: string,
  truppId: string,
  patch: Partial<AtemschutzTrupp>,
  actor: AtemschutzActor,
): Promise<void> {
  updateDocLocal(doc(truppCollection(firecallId), truppId), {
    ...patch,
    ...touched(actor),
  });
}

export async function deleteTrupp(
  firecallId: string,
  truppId: string,
): Promise<void> {
  deleteDocLocal(doc(truppCollection(firecallId), truppId));
}

export type NeueAusgabe = Omit<
  AtemschutzAusgabe,
  'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'
>;

export async function addAusgabe(
  firecallId: string,
  data: NeueAusgabe,
  actor: AtemschutzActor,
): Promise<string> {
  const ref = addDocLocal(ausgabeCollection(firecallId), {
    ...data,
    ...created(actor),
  });
  return ref.id;
}

export async function updateAusgabe(
  firecallId: string,
  ausgabeId: string,
  patch: Partial<NeueAusgabe>,
  actor: AtemschutzActor,
): Promise<void> {
  updateDocLocal(doc(ausgabeCollection(firecallId), ausgabeId), {
    ...patch,
    ...touched(actor),
  });
}

/**
 * Hängt eine Druckabfrage an — mit `arrayUnion` und nicht mit einem
 * überschriebenen Array.
 *
 * Am Sammelplatz und beim Gruppenkommandanten schaut mehr als ein Gerät auf
 * denselben Trupp. Wer das Array aus seinem geladenen Zustand neu schreibt,
 * löscht damit die Abfrage, die eine Sekunde vorher von einem anderen Gerät
 * kam — genau den Wert, auf den es ankommt. `arrayUnion` hängt serverseitig an.
 *
 * `ueberwachungUids` wird dabei mitgeführt: Wer eine Abfrage erfasst, arbeitet
 * an der Überwachung und soll die Warnungen bekommen. Das ist bewusst *kein*
 * `arrayUnion` — es wäre eines, aber die Liste ist kurz, und `mitUeberwachungsUid`
 * hält die Reihenfolge stabil, an der man sieht, wer zuerst übernommen hat.
 */
export async function addDruckabfrage(
  firecallId: string,
  trupp: AtemschutzTrupp,
  abfrage: Druckabfrage,
  actor: AtemschutzActor,
): Promise<void> {
  updateDocLocal(doc(truppCollection(firecallId), trupp.id as string), {
    abfragen: arrayUnion(abfrage),
    ueberwachungUids: mitUeberwachungsUid(
      trupp.ueberwachungUids,
      actor.userId,
    ),
    ...touched(actor),
  });
}

/**
 * Eine erfasste Meldung korrigieren.
 *
 * `arrayRemove` der alten und `arrayUnion` der neuen Fassung statt eines neu
 * geschriebenen Arrays — aus demselben Grund wie bei `addDruckabfrage`: Die
 * Meldung, die ein zweites Gerät gerade angehängt hat, bleibt erhalten. Zwei
 * Schreibvorgänge, weil ein Update dasselbe Feld nicht zweimal verändern darf;
 * sie gehen in dieser Reihenfolge hinaus. `arrayRemove` vergleicht den ganzen
 * Eintrag — `previous` muss also genau die geladene Fassung sein.
 */
export async function replaceDruckabfrage(
  firecallId: string,
  truppId: string,
  previous: Druckabfrage,
  next: Druckabfrage,
  actor: AtemschutzActor,
): Promise<void> {
  const ref = doc(truppCollection(firecallId), truppId);
  updateDocLocal(ref, { abfragen: arrayRemove(previous), ...touched(actor) });
  updateDocLocal(ref, { abfragen: arrayUnion(next), ...touched(actor) });
}

/** Eine Meldung entfernen — z. B. eine doppelt erfasste. */
export async function deleteDruckabfrage(
  firecallId: string,
  truppId: string,
  abfrage: Druckabfrage,
  actor: AtemschutzActor,
): Promise<void> {
  updateDocLocal(doc(truppCollection(firecallId), truppId), {
    abfragen: arrayRemove(abfrage),
    ...touched(actor),
  });
}

/**
 * Zeit und Druck von Abmarsch oder Rückkehr korrigieren. Ein geleerter Druck
 * wird gelöscht und nicht als `undefined` geschrieben — das lehnt Firestore im
 * Browser ab.
 */
export async function updateTruppEvent(
  firecallId: string,
  truppId: string,
  event: TruppEvent,
  input: TruppEventInput,
  actor: AtemschutzActor,
): Promise<void> {
  const fields = TRUPP_EVENT_FIELDS[event];
  updateDocLocal(doc(truppCollection(firecallId), truppId), {
    [fields.time]: input.zeitpunkt,
    [fields.pressure]:
      typeof input.druck === 'number' ? input.druck : deleteField(),
    ...touched(actor),
  });
}

/**
 * Übernahme der Zeitkontrolle und Änderungen an ihren Feldern.
 *
 * Eigene Funktion statt `updateTrupp`, damit der Aufrufer nicht versehentlich
 * `status` mitschickt: Der Zustandswechsel eines Trupps läuft über
 * `canTransition`, die Überwachung fasst ihn nicht an.
 */
export async function updateUeberwachung(
  firecallId: string,
  truppId: string,
  patch: UeberwachungPatch,
  actor: AtemschutzActor,
): Promise<void> {
  updateDocLocal(doc(truppCollection(firecallId), truppId), {
    ...patch,
    ...touched(actor),
  });
}

/**
 * Vermerkt am Trupp, dass ein Ereignis im Einsatztagebuch steht.
 *
 * Eigene Funktion statt `updateUeberwachung`, weil `tagebuchVermerk` einen
 * **Punktpfad** liefert (`tagebuch.amZiel`): Ein ganzes `tagebuch`-Objekt zu
 * schreiben löschte den Schlüssel, den ein zweites Gerät eine Sekunde vorher
 * gesetzt hat — dieselbe Überlegung wie bei `addDruckabfrage` und `arrayUnion`.
 */
export async function vermerkeTagebuch(
  firecallId: string,
  truppId: string,
  ereignis: TagebuchEreignis,
  actor: AtemschutzActor,
): Promise<void> {
  updateDocLocal(doc(truppCollection(firecallId), truppId), {
    ...tagebuchVermerk(ereignis, actor.now),
    ...touched(actor),
  });
}
