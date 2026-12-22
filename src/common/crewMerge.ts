/**
 * Zusammenführen der Besatzung über mehrere BlaulichtSMS-Alarme (#835).
 *
 * BlaulichtSMS vergibt die Empfänger-ID je Alarm, nicht je Person: Wer in zwei
 * Alarmen zugesagt hat, kommt mit zwei verschiedenen IDs. Über Alarme hinweg ist
 * deshalb der normalisierte Name (`normalizePersonName`) die Kennung; innerhalb
 * eines Alarms bleibt die ID maßgeblich — zwei Empfänger desselben Alarms mit
 * gleichem Namen sind zwei Menschen.
 *
 * Rein funktional, damit `syncFromAlarms` (schreibt) und das Board (zeigt an)
 * dieselbe Zuordnung treffen.
 */
import type {
  CrewAssignment,
  CrewFunktion,
  CrewQualification,
} from '../components/firebase/firestore';
import { normalizePersonName } from './fahrtenbuch';

const DEFAULT_FUNKTION: CrewFunktion = 'Feuerwehrmann';

/** Eine Funktion eines Empfängers, wie BlaulichtSMS sie liefert. */
export interface CrewRecipientFunction {
  functionId: string;
  name: string;
  order: number;
  shortForm: string;
  backgroundHexColorCode: string;
  foregroundHexColorCode: string;
}

export interface CrewRecipient {
  id: string;
  name: string;
  participation: 'yes' | 'no' | 'unknown' | 'pending';
  functions?: readonly CrewRecipientFunction[];
  participationMessage?: string | null;
  estimatedArrival?: string | null;
  /**
   * Ausgeblendet, etwa ein Tablet (`hiddenRecipients.ts`): zählt weder als
   * Zusage noch als weitere Person.
   */
  hidden?: boolean;
}

/** Was von einem BlaulichtSMS-Alarm gebraucht wird. */
export interface CrewAlarm {
  /** Decides which response counts when a person answered several alarms. */
  alarmDate?: string;
  recipients: readonly CrewRecipient[];
}

/** What a person sent along with the confirmation; `null` = nothing. */
export interface CrewResponse {
  participationMessage: string | null;
  estimatedArrival: string | null;
}

/** Response of a recipient; blank texts and unreadable times count as missing. */
function toResponse(r: Partial<CrewResponse>): CrewResponse {
  const arrival = r.estimatedArrival;
  return {
    participationMessage: r.participationMessage?.trim() || null,
    estimatedArrival: arrival && Number.isFinite(Date.parse(arrival)) ? arrival : null,
  };
}

const hasResponse = (r: CrewResponse) => !!(r.participationMessage || r.estimatedArrival);

/** Eine Person, die in mindestens einem Alarm zugesagt hat. */
export interface ConfirmedPerson extends CrewResponse {
  /** Die ID aus dem ersten Alarm, der die Person nennt. */
  id: string;
  name: string;
  /** Alle IDs, unter denen die Person in den Alarmen vorkommt. */
  ids: string[];
  /** Normalisierter Name; leer, wenn der Name nichts hergibt. */
  key: string;
  /** Qualifikationen aus allen Alarmen, je Funktion einmal, nach `order`. */
  qualifications: CrewQualification[];
}

export function toQualification(f: CrewRecipientFunction): CrewQualification {
  return {
    id: f.functionId,
    shortForm: f.shortForm,
    name: f.name,
    order: f.order,
    backgroundColor: f.backgroundHexColorCode,
    color: f.foregroundHexColorCode,
  };
}

/** Fügt Qualifikationen hinzu, je ID einmal, sortiert nach `order`. */
function mergeQualifications(
  current: CrewQualification[],
  functions: readonly CrewRecipientFunction[] | undefined,
): CrewQualification[] {
  const byId = new Map(current.map((q) => [q.id, q]));
  for (const f of functions ?? []) {
    if (!byId.has(f.functionId)) byId.set(f.functionId, toQualification(f));
  }
  return [...byId.values()].sort(
    (a, b) => a.order - b.order || a.shortForm.localeCompare(b.shortForm),
  );
}

/** Gleiche Qualifikationen? Fehlend gilt wie leer. */
function sameQualifications(
  a: CrewQualification[] | undefined,
  b: CrewQualification[],
): boolean {
  const left = a ?? [];
  return (
    left.length === b.length &&
    left.every(
      (q, i) =>
        q.id === b[i].id &&
        q.shortForm === b[i].shortForm &&
        q.name === b[i].name &&
        q.order === b[i].order &&
        q.backgroundColor === b[i].backgroundColor &&
        q.color === b[i].color,
    )
  );
}

type CrewLike = Pick<
  CrewAssignment,
  'recipientId' | 'name' | 'source' | 'vehicleId' | 'funktion'
>;

/**
 * Von Hand angelegt: `source: 'manual'`, oder — bei Einträgen aus der Zeit vor
 * dem Feld `source` — die historische Vorsilbe `manual-` an der ID.
 */
export const isManualEntry = (a: Pick<CrewAssignment, 'source' | 'recipientId'>) =>
  a.source === 'manual' ||
  (a.source === undefined && a.recipientId.startsWith('manual-'));

/**
 * Die Vereinigung der Zusagen aller Alarme, eine Person je Eintrag.
 *
 * Ein Empfänger trifft eine schon bekannte Person über die ID oder, wenn die
 * ID neu ist, über den Namen — aber nur eine Person, die in *diesem* Alarm noch
 * nicht vergeben ist. So bleiben gleichnamige Empfänger eines Alarms getrennt.
 * Name und Haupt-ID kommen aus dem ersten Alarm, der die Person nennt.
 *
 * Message and arrival come as a pair from the newest alarm that has either:
 * an arrival time from an older alarm would contradict the newer message.
 */
export function collectConfirmedPersons(
  alarms: CrewAlarm[],
): ConfirmedPerson[] {
  const persons: ConfirmedPerson[] = [];
  const byId = new Map<string, number>();
  const byKey = new Map<string, number[]>();
  /** Date of the alarm each person's response was taken from. */
  const respondedAt = new Map<number, string>();

  for (const alarm of alarms) {
    const claimedInAlarm = new Set<number>();
    for (const r of alarm.recipients) {
      if (r.participation !== 'yes' || r.hidden) continue;
      const key = normalizePersonName(r.name);
      let index = byId.get(r.id);
      if (index === undefined && key) {
        index = byKey.get(key)?.find((i) => !claimedInAlarm.has(i));
      }
      if (index === undefined) {
        index =
          persons.push({
            id: r.id,
            name: r.name,
            ids: [r.id],
            key,
            qualifications: [],
            participationMessage: null,
            estimatedArrival: null,
          }) - 1;
        if (key) byKey.set(key, [...(byKey.get(key) ?? []), index]);
      } else if (!persons[index].ids.includes(r.id)) {
        persons[index].ids.push(r.id);
      }
      persons[index].qualifications = mergeQualifications(
        persons[index].qualifications,
        r.functions,
      );
      const response = toResponse(r);
      const alarmDate = alarm.alarmDate ?? '';
      if (hasResponse(response) && alarmDate >= (respondedAt.get(index) ?? '')) {
        Object.assign(persons[index], response);
        respondedAt.set(index, alarmDate);
      }
      byId.set(r.id, index);
      claimedInAlarm.add(index);
    }
  }
  return persons;
}

/**
 * Die Person, zu der ein Besatzungseintrag gehört, als Index in `persons` —
 * `undefined`, wenn keine passt.
 *
 * Zuerst über die ID. Ein Eintrag, dessen ID in keinem Alarm zugesagt hat,
 * trifft eine Person über den Namen: So findet sich wieder, wer unter der ID
 * eines anderen Alarms oder von Hand eingetragen wurde. Dabei wird eine noch
 * nicht getroffene Person bevorzugt.
 */
export function matchCrewToPersons(
  assignments: Pick<CrewAssignment, 'recipientId' | 'name'>[],
  persons: ConfirmedPerson[],
): (number | undefined)[] {
  const byId = new Map<string, number>();
  const byKey = new Map<string, number[]>();
  persons.forEach((p, i) => {
    for (const id of p.ids) byId.set(id, i);
    if (p.key) byKey.set(p.key, [...(byKey.get(p.key) ?? []), i]);
  });

  const result = assignments.map((a) => byId.get(a.recipientId));
  const matched = new Set(
    result.filter((i): i is number => i !== undefined),
  );
  assignments.forEach((a, idx) => {
    if (result[idx] !== undefined) return;
    const candidates = byKey.get(normalizePersonName(a.name));
    if (!candidates) return;
    const target = candidates.find((i) => !matched.has(i)) ?? candidates[0];
    result[idx] = target;
    matched.add(target);
  });
  return result;
}

/**
 * Wie viel an einem Eintrag von Hand gemacht wurde. Ein Fahrzeug wiegt mehr
 * als eine Funktion, beides mehr als die Herkunft „von Hand".
 */
function editScore(a: CrewLike): number {
  return (
    (a.vehicleId ? 4 : 0) +
    (a.funktion && a.funktion !== DEFAULT_FUNKTION ? 2 : 0) +
    (isManualEntry(a) ? 1 : 0)
  );
}

/**
 * Der Index des Eintrags, der von mehreren Einträgen derselben Person bleibt:
 * der am meisten bearbeitete, bei Gleichstand der erste.
 */
export function pickKeeper(entries: CrewLike[]): number {
  let best = 0;
  for (let i = 1; i < entries.length; i++) {
    if (editScore(entries[i]) > editScore(entries[best])) best = i;
  }
  return best;
}

/** Schlüssel, unter dem Einträge als dieselbe Person gelten. */
function groupKeys(
  assignments: Pick<CrewAssignment, 'recipientId' | 'name'>[],
  persons: ConfirmedPerson[],
): string[] {
  const matches = matchCrewToPersons(assignments, persons);
  return assignments.map((a, i) =>
    matches[i] !== undefined ? `person:${matches[i]}` : `id:${a.recipientId}`,
  );
}

/**
 * Die Einträge, die das Board zeigt.
 *
 * Mit Alarmen: von Hand angelegte Einträge immer, aus Alarmen übernommene nur,
 * solange die Person — unter welcher ID auch immer — zugesagt hat. Ohne Alarme
 * (`null` oder leer) alle Einträge. Je Person bleibt ein Eintrag, und zwar der
 * bearbeitete, nicht einfach der erste: Bis `syncFromAlarms` aufgeräumt hat,
 * soll das Board schon zeigen, was danach übrig bleibt.
 */
export function visibleCrewAssignments<T extends CrewAssignment>(
  assignments: T[],
  alarms: CrewAlarm[] | null | undefined,
): T[] {
  const hasAlarms = !!alarms && alarms.length > 0;
  const persons = hasAlarms ? collectConfirmedPersons(alarms) : [];
  const matches = matchCrewToPersons(assignments, persons);
  const keys = groupKeys(assignments, persons);

  const groups = new Map<string, number[]>();
  assignments.forEach((a, i) => {
    if (hasAlarms && !isManualEntry(a) && matches[i] === undefined) return;
    groups.set(keys[i], [...(groups.get(keys[i]) ?? []), i]);
  });

  const keep = new Set<number>();
  for (const indices of groups.values()) {
    keep.add(indices[pickKeeper(indices.map((i) => assignments[i]))]);
  }
  return assignments.filter((_, i) => keep.has(i));
}

/**
 * Wie `visibleCrewAssignments`, aber nur Personen, die in BlaulichtSMS
 * zugesagt haben — für die Einteilung am Tablet, die mit den Zusagen
 * arbeitet.
 *
 * Mit geladenen Alarmen zählt die Zusage dort; von Hand angelegte Einträge
 * bleiben nur, wenn sie über die ID oder den Namen eine Zusage treffen. Ohne
 * geladene Alarme — BlaulichtSMS liefert nur aktuelle, ein älterer Alarm
 * fehlt also — tragen die gespeicherten Übernahmen aus dem Alarm: alle
 * Einträge, die nicht von Hand angelegt wurden.
 */
export function confirmedCrewAssignments<T extends CrewAssignment>(
  assignments: T[],
  alarms: CrewAlarm[] | null | undefined,
): T[] {
  if (!alarms?.length) {
    return visibleCrewAssignments(assignments, null).filter(
      (a) => !isManualEntry(a),
    );
  }
  const persons = collectConfirmedPersons(alarms);
  const visible = visibleCrewAssignments(assignments, alarms);
  const matches = matchCrewToPersons(visible, persons);
  return visible.filter((_, i) => matches[i] !== undefined);
}

/**
 * Kennung des Stands der Zusagen: ändert sich, sobald jemand neu zusagt oder
 * eine Zusage zurückzieht oder ihr Text bzw. ihre Ankunftszeit sich ändert,
 * nicht bei Absagen. Damit wird die Besatzung beim
 * Nachladen der Alarme nur dann abgeglichen, wenn es etwas zu übernehmen gibt.
 */
export function confirmedRecipientsKey(
  alarms: CrewAlarm[] | null | undefined,
): string {
  return (alarms ?? [])
    .flatMap((a) => a.recipients)
    .filter((r) => r.participation === 'yes' && !r.hidden)
    .map((r) => {
      const response = toResponse(r);
      return hasResponse(response)
        ? `${r.id}:${response.participationMessage ?? ''}:${response.estimatedArrival ?? ''}`
        : r.id;
    })
    .sort()
    .join(',');
}

export interface CrewDoc {
  id: string;
  data: CrewAssignment;
}

export interface CrewSyncPlan {
  /** Dokumente, die als Duplikat wegfallen. */
  deleteIds: string[];
  /** Zuteilungen, die von einem Duplikat auf den behaltenen Eintrag wandern. */
  updates: {
    id: string;
    changes: Partial<
      Pick<
        CrewAssignment,
        | 'vehicleId'
        | 'vehicleName'
        | 'funktion'
        | 'qualifications'
        | 'participationMessage'
        | 'estimatedArrival'
      >
    >;
  }[];
  /** Zugesagte Personen ohne Eintrag. */
  create: ConfirmedPerson[];
}

/** IDs und normalisierte Namen der ausgeblendeten Empfänger aller Alarme. */
export interface HiddenRecipients {
  ids: ReadonlySet<string>;
  keys: ReadonlySet<string>;
}

/**
 * Ausgeblendete Empfänger aus den Alarmen und aus der Namensliste der Gruppe
 * (`hiddenRecipients`). Die Liste trägt auch, wenn BlaulichtSMS den Alarm
 * nicht mehr liefert — dann stehen die Tablets noch in der Besatzung.
 */
export function collectHiddenRecipients(
  alarms: CrewAlarm[] | null | undefined,
  names: readonly string[] = [],
): HiddenRecipients {
  const ids = new Set<string>();
  const keys = new Set(names.map(normalizePersonName).filter(Boolean));
  for (const r of (alarms ?? []).flatMap((a) => a.recipients)) {
    if (!r.hidden) continue;
    ids.add(r.id);
    const key = normalizePersonName(r.name);
    if (key) keys.add(key);
  }
  return { ids, keys };
}

/** Ein aus dem Alarm übernommener Eintrag eines ausgeblendeten Empfängers. */
export function isHiddenCrewEntry(
  a: Pick<CrewAssignment, 'recipientId' | 'name' | 'source'>,
  hidden: HiddenRecipients,
): boolean {
  return (
    !isManualEntry(a) &&
    (hidden.ids.has(a.recipientId) || hidden.keys.has(normalizePersonName(a.name)))
  );
}

/**
 * Was `syncFromAlarms` an der Besatzung ändern muss.
 *
 * Mehrere Einträge derselben Person — gleiche ID oder dieselbe zugesagte
 * Person unter verschiedenen IDs — werden auf einen zurückgeführt. Es bleibt
 * der bearbeitete Eintrag; hat ein wegfallender Eintrag ein Fahrzeug oder eine
 * Funktion, die dem behaltenen fehlt, wandert sie mit, damit keine Zuteilung
 * verloren geht.
 */
export function planCrewSync(
  docs: CrewDoc[],
  persons: ConfirmedPerson[],
  hidden?: HiddenRecipients,
): CrewSyncPlan {
  const assignments = docs.map((d) => d.data);
  const matches = matchCrewToPersons(assignments, persons);
  const keys = groupKeys(assignments, persons);

  const plan: CrewSyncPlan = { deleteIds: [], updates: [], create: [] };

  // Aus dem Alarm übernommene Einträge ausgeblendeter Empfänger (Tablets)
  // fallen weg — sonst blieben sie am Monitor stehen, der die Besatzung
  // ungefiltert liest. Von Hand Angelegtes bleibt.
  const isHidden = (a: CrewAssignment, i: number) =>
    !!hidden && matches[i] === undefined && isHiddenCrewEntry(a, hidden);

  const groups = new Map<string, number[]>();
  keys.forEach((key, i) => {
    if (isHidden(assignments[i], i)) {
      plan.deleteIds.push(docs[i].id);
      return;
    }
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });

  for (const indices of groups.values()) {
    const entries = indices.map((i) => assignments[i]);
    const keeperPos = pickKeeper(entries);
    const keeper = entries[keeperPos];
    const changes: CrewSyncPlan['updates'][number]['changes'] = {};
    for (const [pos, entry] of entries.entries()) {
      if (pos === keeperPos) continue;
      if (!keeper.vehicleId && !changes.vehicleId && entry.vehicleId) {
        changes.vehicleId = entry.vehicleId;
        changes.vehicleName = entry.vehicleName;
      }
      if (
        (!keeper.funktion || keeper.funktion === DEFAULT_FUNKTION) &&
        !changes.funktion &&
        entry.funktion &&
        entry.funktion !== DEFAULT_FUNKTION
      ) {
        changes.funktion = entry.funktion;
      }
      plan.deleteIds.push(docs[indices[pos]].id);
    }
    // Qualifikationen kommen aus dem Alarm, nicht von Hand: Sie folgen der
    // zugesagten Person, auch am Eintrag ohne Duplikat.
    const personIndex = indices
      .map((i) => matches[i])
      .find((m): m is number => m !== undefined);
    if (personIndex !== undefined) {
      const { qualifications, participationMessage, estimatedArrival } = persons[personIndex];
      if (!sameQualifications(keeper.qualifications, qualifications)) {
        changes.qualifications = qualifications;
      }
      if ((keeper.participationMessage ?? null) !== participationMessage) {
        changes.participationMessage = participationMessage;
      }
      if ((keeper.estimatedArrival ?? null) !== estimatedArrival) {
        changes.estimatedArrival = estimatedArrival;
      }
    }
    if (Object.keys(changes).length > 0) {
      plan.updates.push({ id: docs[indices[keeperPos]].id, changes });
    }
  }

  const matched = new Set(matches.filter((i): i is number => i !== undefined));
  plan.create = persons.filter((_, i) => !matched.has(i));
  return plan;
}

/**
 * Die Empfänger, die in keinem Alarm zugesagt haben — für die Auswahl
 * „Weitere Person hinzufügen". Je Person einmal, auch wenn sie in mehreren
 * Alarmen steht, und niemand, der in einem anderen Alarm zugesagt hat oder
 * schon in der Besatzung steht.
 */
export function collectUnconfirmedRecipients(
  alarms: CrewAlarm[],
  crew: Pick<CrewAssignment, 'recipientId' | 'name'>[],
): CrewRecipient[] {
  const persons = collectConfirmedPersons(alarms);
  const takenIds = new Set([
    ...crew.map((a) => a.recipientId),
    ...persons.flatMap((p) => p.ids),
  ]);
  const takenKeys = new Set(
    [...crew.map((a) => normalizePersonName(a.name)), ...persons.map((p) => p.key)]
      .filter(Boolean),
  );

  const result: CrewRecipient[] = [];
  for (const alarm of alarms) {
    for (const r of alarm.recipients) {
      if (r.participation === 'yes' || r.hidden || takenIds.has(r.id)) continue;
      const key = normalizePersonName(r.name);
      if (key && takenKeys.has(key)) continue;
      takenIds.add(r.id);
      if (key) takenKeys.add(key);
      result.push({ id: r.id, name: r.name, participation: r.participation });
    }
  }
  return result;
}
