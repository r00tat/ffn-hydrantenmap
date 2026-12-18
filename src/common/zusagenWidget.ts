import type { CrewAssignment, Fzg } from '../components/firebase/firestore';
import { vehicleSummaryEntries } from './crew/vehicleSummary';
import { DEFAULT_CREW_FUNKTION, findCrewFunktion, type CrewFunktionDef } from './crewFunktionen';
import { collectHiddenRecipients, isHiddenCrewEntry, visibleCrewAssignments } from './crewMerge';
import { replacedByFunktion } from './crewProposal/crewDisplay';
import { sortByDispatchOrder } from './crewProposal/dispatchOrder';
import type { EinteilungRules } from './crewProposal/einteilungRules';
import { buildProposalInput, vehicleSeats } from './crewProposal/proposalInput';
import { proposeCrew, type ProposalInput } from './crewProposal/proposeCrew';
import type { FahrtenbuchPerson } from './fahrtenbuch';
import { nimmtBesatzung } from './vehicle-utils';
import { WIDGET_PUSH_MAX_BYTES, widgetPushBytes } from './widgetPush';

/** Längster Einsatzname im Kopf des Widgets. */
export const ZUSAGEN_FIRECALL_NAME_MAX = 60;
/** Längster Personenname im Widget. */
export const ZUSAGEN_NAME_MAX = 30;
/** Längste Liste der Qualifikationen je Person. */
export const ZUSAGEN_QUALIFICATIONS_MAX = 24;
/** Höchstens so viele Personen je Nachricht, vor der Byte-Grenze. */
export const ZUSAGEN_MAX_PERSONS = 60;
/** Ein Einsatz, der älter ist, gilt nicht mehr als laufender Alarm. */
export const ZUSAGEN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface ZusagenWidgetVehicle {
  id: string;
  name: string;
  /** Eingeteilt[/Sitzplätze] und die besetzten Funktionen, etwa `7/9 GK MA ATS×2`. */
  summary: string;
  /** Kürzel der fehlenden Pflichtfunktionen, etwa `GK MA`; fehlt, wenn alles da ist. */
  missing?: string;
}

export interface ZusagenWidgetPerson {
  id: string;
  name: string;
  /** Index in `vehicles`; fehlt = nicht eingeteilt. */
  v?: number;
  /** Kürzel der Funktion; fehlt bei der Vorgabe (FM). */
  f?: string;
  /** Kürzel der Qualifikationen aus BlaulichtSMS, durch Leerzeichen getrennt. */
  q?: string;
}

/**
 * Was das Zusagen-Widget der Android-App zeigt (`ZusagenWidgetModel.kt`,
 * docs/startbildschirm.md). Fehlende Werte fehlen im JSON (kein `null`).
 * Ohne laufenden Alarm: `firecallId` leer und leere Listen.
 */
export interface ZusagenWidgetState {
  firecallId: string;
  firecallName: string;
  /** Alarmzeit in ms. */
  alarmAt: number;
  generatedAt: number;
  canWrite: boolean;
  /** Beschriftung des Vorschlag-Knopfs; fehlt = keine Einteilungsregeln. */
  proposeLabel?: 'vorschlag' | 'auffuellen';
  vehicles: ZusagenWidgetVehicle[];
  persons: ZusagenWidgetPerson[];
  /** Auswahl im Popup „Person einteilen". */
  functions: { id: string; short: string }[];
  /** Personen, die über der Grenze liegen und fehlen. */
  more: number;
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) : text;
}

/** Stand „kein laufender Alarm". */
export function emptyZusagenWidgetState(now: number, canWrite = false): ZusagenWidgetState {
  return {
    firecallId: '',
    firecallName: '',
    alarmAt: 0,
    generatedAt: now,
    canWrite,
    vehicles: [],
    persons: [],
    functions: [],
    more: 0,
  };
}

/** Läuft der Alarm noch (nicht älter als 24 h)? */
export function isRunningAlarm(alarmAt: number | undefined, now: number): boolean {
  return alarmAt !== undefined && Number.isFinite(alarmAt) && now - alarmAt <= ZUSAGEN_MAX_AGE_MS;
}

/**
 * Die Personen der Einteilung, wie sie die Fahrzeugeinteilung ohne geladene
 * Alarme zeigt: je Person ein Eintrag, ausgeblendete Empfänger (Tablets) weg.
 */
export function zusagenCrew<T extends CrewAssignment>(
  crew: readonly T[],
  rules: Pick<EinteilungRules, 'hiddenRecipients'> | undefined,
): (T & { id: string })[] {
  const hidden = collectHiddenRecipients(null, rules?.hiddenRecipients);
  return visibleCrewAssignments([...crew], null).filter(
    (a): a is T & { id: string } => !!a.id && !isHiddenCrewEntry(a, hidden),
  );
}

/** Fahrzeuge der Einteilung: aktiv, mit Besatzung, in der Ausrückeordnung. */
export function zusagenVehicles(
  vehicles: readonly Fzg[],
  dispatchOrder: { vehicles: string[] } | undefined,
): (Fzg & { id: string })[] {
  const active = vehicles.filter(
    (v): v is Fzg & { id: string } =>
      !!v.id && v.deleted !== true && v.type === 'vehicle' && nimmtBesatzung(v),
  );
  return sortByDispatchOrder(active, (v) => v.name, dispatchOrder);
}

/**
 * Eingabe des Einteilungsvorschlags für das Widget, oder `undefined` ohne
 * Regeln. Die Reihenfolge der Fahrzeuge kommt aus der am Einsatz
 * gespeicherten Ausrückeordnung (`firecall.dispatchOrder`), wie am Monitor —
 * wie `withDispatchOrder`, nur ohne die vollständige Regel.
 */
export function zusagenProposalInput({
  crew,
  vehicles,
  personal,
  rules,
  dispatchOrder,
}: {
  crew: readonly CrewAssignment[];
  vehicles: readonly Fzg[];
  personal: readonly FahrtenbuchPerson[];
  rules: EinteilungRules | undefined;
  dispatchOrder: { name?: string; vehicles: string[] } | undefined;
}): ProposalInput | undefined {
  if (!rules?.stages.length) return undefined;
  return buildProposalInput({
    persons: zusagenCrew(crew, rules),
    vehicles: zusagenVehicles(vehicles, dispatchOrder),
    personal,
    rules: dispatchOrder?.vehicles.length ? { ...rules, vehicleOrder: dispatchOrder.vehicles } : rules,
  });
}

function shortOf(funktionen: readonly CrewFunktionDef[], id: string): string {
  return findCrewFunktion(funktionen, id).shortForm;
}

/**
 * Was das Zusagen-Widget zeigt — am Server (`sendZusagenWidgetUpdate`) und in
 * der offenen App (`ZusagenWidgetSync`) mit derselben Rechnung.
 *
 * Personen: zuerst die Eingeteilten nach Fahrzeug (Reihenfolge der
 * Ausrückeordnung) und Funktion, dann die übrigen nach Namen. Höchstens
 * `ZUSAGEN_MAX_PERSONS`, Namen gekürzt; passt die Nachricht dann noch nicht
 * unter die FCM-Grenze, fallen Personen von hinten weg — zuerst die ohne
 * Fahrzeug. Was fehlt, zählt `more`.
 *
 * Reicht selbst das nicht (sehr viele Fahrzeuge oder Funktionen), folgt eine
 * zweite Stufe (`shrinkZusagenWidgetState`): Die Fahrzeuge verlieren ihre
 * Details (`missing`, die Funktionen in `summary` — die Zahl bleibt), dann
 * fallen Fahrzeuge von hinten weg (Reihenfolge der Ausrückeordnung bleibt),
 * zuletzt Funktionen der Auswahl.
 */
export function buildZusagenWidgetState({
  firecallId,
  firecallName,
  alarmAt,
  canWrite,
  crew,
  vehicles,
  funktionen,
  rules,
  dispatchOrder,
  personal = [],
  now,
}: {
  firecallId: string;
  firecallName: string;
  alarmAt: number;
  canWrite: boolean;
  crew: readonly CrewAssignment[];
  vehicles: readonly Fzg[];
  funktionen: readonly CrewFunktionDef[];
  rules: EinteilungRules | undefined;
  dispatchOrder: { name?: string; vehicles: string[] } | undefined;
  personal?: readonly FahrtenbuchPerson[];
  now: number;
}): ZusagenWidgetState {
  const persons = zusagenCrew(crew, rules);
  const crewVehicles = zusagenVehicles(vehicles, dispatchOrder);
  const replacedBy = replacedByFunktion(rules);
  const vehicleIndex = new Map(crewVehicles.map((v, i) => [v.id, i]));
  const funktionOrder = new Map(funktionen.map((f, i) => [f.id, i]));

  const widgetVehicles: ZusagenWidgetVehicle[] = crewVehicles.map((vehicle) => {
    const onVehicle = persons.filter((p) => p.vehicleId === vehicle.id);
    const seats = vehicleSeats(vehicle, rules);
    const entries = vehicleSummaryEntries(onVehicle, replacedBy);
    const present = entries
      .filter((e) => e.count > 0)
      .map((e) => {
        const short = shortOf(funktionen, e.id);
        return e.count > 1 ? `${short}×${e.count}` : short;
      });
    const missing = entries.filter((e) => e.count === 0).map((e) => shortOf(funktionen, e.id));
    const count = seats !== undefined ? `${onVehicle.length}/${seats}` : `${onVehicle.length}`;
    return {
      id: vehicle.id,
      name: truncate(vehicle.name, ZUSAGEN_NAME_MAX),
      summary: [count, ...present].join(' '),
      ...(missing.length ? { missing: missing.join(' ') } : {}),
    };
  });

  const toPerson = (a: CrewAssignment & { id: string }): ZusagenWidgetPerson => {
    const v = a.vehicleId !== null ? vehicleIndex.get(a.vehicleId) : undefined;
    const q = [...(a.qualifications ?? [])]
      .sort((x, y) => x.order - y.order)
      .map((x) => x.shortForm)
      .filter(Boolean)
      .join(' ');
    const funktion = a.funktion || DEFAULT_CREW_FUNKTION;
    return {
      id: a.id,
      name: truncate(a.name, ZUSAGEN_NAME_MAX),
      ...(v !== undefined ? { v } : {}),
      ...(funktion !== DEFAULT_CREW_FUNKTION ? { f: shortOf(funktionen, funktion) } : {}),
      ...(q ? { q: truncate(q, ZUSAGEN_QUALIFICATIONS_MAX) } : {}),
    };
  };
  const byName = (a: CrewAssignment, b: CrewAssignment) =>
    a.name.localeCompare(b.name, 'de') || (a.id ?? '').localeCompare(b.id ?? '');
  const rankOfFunktion = (a: CrewAssignment) =>
    funktionOrder.get(a.funktion || DEFAULT_CREW_FUNKTION) ?? funktionen.length;
  const assigned = persons
    .filter((p) => p.vehicleId !== null && vehicleIndex.has(p.vehicleId))
    .sort(
      (a, b) =>
        vehicleIndex.get(a.vehicleId!)! - vehicleIndex.get(b.vehicleId!)! ||
        rankOfFunktion(a) - rankOfFunktion(b) ||
        byName(a, b),
    );
  const unassigned = persons
    .filter((p) => p.vehicleId === null || !vehicleIndex.has(p.vehicleId))
    .sort(byName);
  const all = [...assigned, ...unassigned].map(toPerson);

  let proposeLabel: ZusagenWidgetState['proposeLabel'];
  const input = zusagenProposalInput({ crew, vehicles, personal, rules, dispatchOrder });
  if (input) {
    proposeLabel =
      input.vehicles.length > 0 && proposeCrew(input).mode === 'seats' ? 'auffuellen' : 'vorschlag';
  }

  const state: ZusagenWidgetState = {
    firecallId,
    firecallName: truncate(firecallName, ZUSAGEN_FIRECALL_NAME_MAX),
    alarmAt,
    generatedAt: now,
    canWrite,
    ...(proposeLabel ? { proposeLabel } : {}),
    vehicles: widgetVehicles,
    persons: all.slice(0, ZUSAGEN_MAX_PERSONS),
    functions: funktionen.filter((f) => !f.hidden).map((f) => ({ id: f.id, short: f.shortForm })),
    more: Math.max(0, all.length - ZUSAGEN_MAX_PERSONS),
  };
  return shrinkZusagenWidgetState(state);
}

/**
 * Bringt den Stand unter die FCM-Grenze (`WIDGET_PUSH_MAX_BYTES`), siehe
 * `buildZusagenWidgetState`. Ändert `state` und gibt ihn zurück.
 */
export function shrinkZusagenWidgetState(state: ZusagenWidgetState): ZusagenWidgetState {
  const tooBig = () => widgetPushBytes('zusagen', state.firecallId, state) > WIDGET_PUSH_MAX_BYTES;
  // Die Liste ist so sortiert, dass die ohne Fahrzeug hinten stehen — sie
  // fallen also zuerst weg.
  while (state.persons.length > 0 && tooBig()) {
    state.persons.pop();
    state.more += 1;
  }
  if (!tooBig()) return state;
  // Ab hier gibt es keine Personen mehr, also auch keinen Index `v`, der auf
  // ein wegfallendes Fahrzeug zeigen könnte.
  state.vehicles = state.vehicles.map(({ id, name, summary }) => ({
    id,
    name,
    summary: summary.split(' ')[0] ?? '',
  }));
  while (state.vehicles.length > 0 && tooBig()) state.vehicles.pop();
  while (state.functions.length > 0 && tooBig()) state.functions.pop();
  return state;
}
