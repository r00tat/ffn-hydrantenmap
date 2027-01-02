/**
 * Einteilungsregeln einer Gruppe: welche Funktionen der Vorschlag in welcher
 * Reihenfolge besetzt (Stufen), wer sie übernehmen kann (Ranglisten der
 * BlaulichtSMS-Qualifikationen) und welche Positionen und Sitzplätze jedes
 * Fahrzeug hat. Abgelegt unter `groups/{groupId}/groupConfig/einteilung`,
 * geschrieben nur per Server Action (docs/einteilung-vorschlag.md).
 *
 * Die Regeln kommen aus dem Browser und aus Firestore; beide Wege laufen durch
 * `resolveEinteilungRules`, damit der Algorithmus nur bereinigte Daten sieht.
 */

import type { CrewFunktionDef } from '../crewFunktionen';
import { sanitizeHiddenRecipients } from '../hiddenRecipients';
import { sanitizeDispatchOrders, type DispatchOrder } from './dispatchOrder';

/** Dokument unter `groups/{groupId}/groupConfig/`. */
export const EINTEILUNG_DOC_ID = 'einteilung';

/**
 * Rang, wenn keiner angegeben ist — an einer Qualifikation in einer Rangliste
 * wie am Rang einer Person. In der Mitte der Spanne, damit sich jemand auch
 * hinter die Personen ohne Rang setzen lässt (51–100).
 */
export const DEFAULT_QUALIFICATION_RANK = 50;
/**
 * Größter Rang. Nicht höher: In den Kosten des Vorschlags muss der ganze
 * Personenrang unter einem Schritt im Rang der Qualifikation bleiben.
 */
export const MAX_QUALIFICATION_RANK = 100;
/**
 * Rang einer Person für die Sitzplätze ohne Anforderung, abgelegt wie ein
 * Kürzel im Personenrang (`qualifikationRang.FM`): Wer kleiner ist, kommt beim
 * Auffüllen zuerst dran, also ins vordere Fahrzeug — etwa erfahrene FM.
 */
export const SEAT_RANK_KEY = 'FM';

export const MAX_POSITION_COUNT = 20;
export const MAX_SEATS = 30;

/**
 * Ein Eintrag einer Rangliste: welche Qualifikation (Kürzel aus BlaulichtSMS)
 * eine Funktion bzw. Position erlaubt und wie bevorzugt sie ist. Der Rang
 * hängt an der Qualifikation in dieser einen Liste; 1 ist der beste, gleicher
 * Rang heißt gleichwertig.
 */
export interface QualificationRank {
  shortForm: string;
  rank?: number;
}

export interface EinteilungStage {
  /**
   * ID einer Funktion der Besatzung (`CrewFunktion`) — oder bei einer
   * Anforderung eine eigene ID mit `REQUIREMENT_PREFIX`.
   */
  funktion: string;
  /**
   * Anforderung ohne Funktion, etwa „Technik": Ihre Plätze am Fahrzeug
   * bekommen Personen mit einem der Kürzel, die Person bleibt aber FM. Wer
   * schon auf dem Fahrzeug sitzt und ein Kürzel hat, deckt einen Platz.
   * Der Text ist zugleich Name und Kennzeichen in der Anzeige.
   */
  requirement?: string;
  /** Wer die Funktion übernehmen kann, nach Rang. */
  qualifications: QualificationRank[];
  /** Nur eine Position je Einsatz, etwa der Einsatzleiter. */
  oncePerFirecall?: boolean;
  /** Bei `oncePerFirecall`: Fahrzeugnamen in Vorzugsreihenfolge. */
  vehiclePreference?: string[];
  /**
   * Funktionen, von denen auf dem Fahrzeug dieser Stufe die erste noch offene
   * entfällt — in Vorrangreihenfolge, etwa ZK, sonst GK. Früher ein einzelner
   * Text; `sanitizeEinteilungRules` liest beides.
   */
  replaces?: string[];
  /**
   * IDs der Ausrückeordnungen, bei denen die Stufe gilt — etwa Atemschutz nur
   * bei Brand. Leer oder fehlend: bei jeder. Ohne gewählte Ausrückeordnung
   * gilt die Stufe immer (`withDispatchOrder`).
   */
  dispatchOrderIds?: string[];
}

export interface VehiclePosition {
  funktion: string;
  /** Anzahl gleicher Positionen; fehlt sie, eine. */
  count?: number;
  /** Eigene Rangliste; ohne sie gilt die der Stufe. */
  qualifications?: QualificationRank[];
}

export interface VehicleRules {
  /**
   * Name aus dem Fahrzeugkatalog. Als Liste gespeichert statt als Feldname,
   * weil Namen wie „RLFA 3000/100" als Schlüssel eines Dokuments taugen nicht.
   */
  vehicleName: string;
  positions: VehiclePosition[];
  /**
   * Sitzplätze insgesamt, mit Führung. In der Einteilung aktivierte Fahrzeuge
   * tragen keine Besatzung, deshalb steht die Zahl hier.
   */
  seats?: number;
  /**
   * Fewest people the vehicle leaves with when people are short; without it
   * the sum of its positions (`minimumCrew` in `vehiclePlan.ts`).
   */
  minCrew?: number;
  /** Anforderung an alle übrigen Sitzplätze; ohne Liste darf jeder sitzen. */
  seatQualifications?: QualificationRank[];
}

export interface EinteilungRules {
  stages: EinteilungStage[];
  vehicles: VehicleRules[];
  /** Ausrückeordnungen je Alarmstufe (`dispatchOrder.ts`). */
  dispatchOrders?: DispatchOrder[];
  /**
   * Reihenfolge der Fahrzeuge für **diesen** Vorschlag, vorne zuerst besetzt —
   * die Fahrzeuge der gewählten Ausrückeordnung (`withDispatchOrder`). Gilt in
   * jeder Stufe vor dem Rang der Qualifikation und für die freien Sitzplätze.
   * Fehlende Fahrzeuge kommen gleichrangig danach. Wird nicht gespeichert.
   */
  vehicleOrder?: string[];
  /**
   * Namen von BlaulichtSMS-Empfängern, die keine Personen sind (Tablets), für
   * Besatzung, Einteilung und Monitor ausgeblendet (`hiddenRecipients.ts`).
   */
  hiddenRecipients?: string[];
}

/** Präfix der IDs von Anforderungen; keine Funktion der Besatzung hat ihn. */
export const REQUIREMENT_PREFIX = 'anforderung:';
const REQUIREMENT_DEFAULT_NAME = 'Anforderung';
const REQUIREMENT_MAX_LENGTH = 24;

/** Ob die ID einer Stufe bzw. Position eine Anforderung ist. */
export function isRequirement(funktion: string): boolean {
  return funktion.startsWith(REQUIREMENT_PREFIX);
}

/** Neue ID für eine Anforderung, eindeutig unter den Stufen. */
export function newRequirementId(stages: readonly EinteilungStage[]): string {
  for (;;) {
    const id = `${REQUIREMENT_PREFIX}${Math.random().toString(36).slice(2, 10)}`;
    if (!stages.some((s) => s.funktion === id)) return id;
  }
}

/**
 * Die Anforderungen als Funktionen für die Anzeige: So zeigen Chips,
 * Auswahllisten und offene Plätze ihren Namen statt der ID.
 */
export function requirementFunktionen(
  rules: Pick<EinteilungRules, 'stages'> | undefined,
): CrewFunktionDef[] {
  return (rules?.stages ?? [])
    .filter((s) => s.requirement)
    .map((s) => ({
      id: s.funktion,
      name: s.requirement!,
      shortForm: s.requirement!,
      backgroundColor: '#ffffff',
      color: '#424242',
      borderColor: '#757575',
      builtin: false,
    }));
}

/** Funktionen der Gruppe samt den Anforderungen der Regeln, für die Anzeige. */
export function withRequirementFunktionen(
  funktionen: readonly CrewFunktionDef[],
  rules: Pick<EinteilungRules, 'stages'> | undefined,
): CrewFunktionDef[] {
  return [...funktionen, ...requirementFunktionen(rules)];
}

/**
 * Was von einer Ausrückeordnung für den Vorschlag zählt: eine ganze Regel oder
 * der Stand am Einsatz (`firecall.dispatchOrder`, ohne Stufen, älter ohne ID).
 */
export type SelectedDispatchOrder = Pick<DispatchOrder, 'vehicles'> &
  Partial<Omit<DispatchOrder, 'vehicles'>>;

/**
 * Ob eine Stufe bei der gewählten Ausrückeordnung gilt. IDs gelöschter
 * Ordnungen zählen nicht; bleibt keine übrig, gilt die Stufe immer. Ohne
 * gewählte Ordnung (oder ohne deren ID, etwa ein älterer Stand am Einsatz)
 * ist nicht bekannt, worum es geht — dann lieber vorschlagen als weglassen.
 */
export function stageApplies(
  stage: EinteilungStage,
  order: SelectedDispatchOrder | undefined,
  knownOrderIds: readonly string[],
): boolean {
  const ids = (stage.dispatchOrderIds ?? []).filter((id) => knownOrderIds.includes(id));
  if (!ids.length || !order?.id) return true;
  return ids.includes(order.id);
}

/**
 * Die Regeln für den Vorschlag bei einer Ausrückeordnung: deren Reihenfolge
 * der Fahrzeuge, und nur die Stufen, die bei ihr gelten.
 */
export function withDispatchOrder(
  rules: EinteilungRules,
  order: SelectedDispatchOrder | undefined,
): EinteilungRules {
  const knownOrderIds = (rules.dispatchOrders ?? []).map((o) => o.id);
  const stages = rules.stages.filter((s) => stageApplies(s, order, knownOrderIds));
  if (stages.length === rules.stages.length && !order?.vehicles.length) return rules;
  return {
    ...rules,
    stages: stages.length === rules.stages.length ? rules.stages : stages,
    ...(order?.vehicles.length ? { vehicleOrder: order.vehicles } : {}),
  };
}

export const EMPTY_EINTEILUNG_RULES: EinteilungRules = { stages: [], vehicles: [] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function boundedInt(value: unknown, min: number, max: number): number | undefined {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof number === 'number' && Number.isInteger(number) && number >= min && number <= max
    ? number
    : undefined;
}

/** Rang eines Eintrags; fehlt er oder ist er ungültig, die Vorgabe (50). */
export function rankOf(entry: QualificationRank): number {
  return boundedInt(entry.rank, 1, MAX_QUALIFICATION_RANK) ?? DEFAULT_QUALIFICATION_RANK;
}

/**
 * Eine Zeile der Rangliste in der Verwaltung: Der Rang ergibt sich aus der
 * Reihenfolge, `tied` fasst einen Eintrag mit dem darüber zu einem Rang
 * zusammen (gleichwertig).
 */
export interface RankRow {
  shortForm: string;
  tied: boolean;
}

/** Gespeicherte Rangliste → Zeilen, nach Rang sortiert (stabil). */
export function toRankRows(list: readonly QualificationRank[]): RankRow[] {
  const sorted = list
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => rankOf(a.entry) - rankOf(b.entry) || a.index - b.index)
    .map(({ entry }) => entry);
  return sorted.map((entry, i) => ({
    shortForm: entry.shortForm,
    tied: i > 0 && rankOf(entry) === rankOf(sorted[i - 1]),
  }));
}

/** Zeilen → Rangliste mit dichten Rängen: 1, 2, 2, 3 … */
export function fromRankRows(rows: readonly RankRow[]): QualificationRank[] {
  let rank = 0;
  return rows.map((row, i) => {
    if (i === 0 || !row.tied) rank += 1;
    return { shortForm: row.shortForm, rank };
  });
}

/**
 * Rangliste bereinigen: Kürzel getrimmt, leere und doppelte weg, dann dicht
 * durchnummeriert (1, 2, 2, 3 …) — so, wie der Editor sie zeigt. Einträge ohne
 * Rang (aus der Zeit vor der Drag-&-Drop-Liste) rücken ans Ende, bekommen aber
 * einen Rang statt der Vorgabe. Sonst zeigte der Editor „1." und der Vorschlag
 * rechnete mit der Vorgabe.
 */
export function sanitizeRankList(value: unknown): QualificationRank[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: QualificationRank[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) continue;
    const shortForm = cleanString(raw.shortForm);
    if (!shortForm || seen.has(shortForm)) continue;
    seen.add(shortForm);
    const rank = boundedInt(raw.rank, 1, MAX_QUALIFICATION_RANK);
    result.push(rank === undefined ? { shortForm } : { shortForm, rank });
  }
  return fromRankRows(toRankRows(result));
}

function uniqueNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(cleanString).filter((v): v is string => !!v))];
}

function sanitizeStage(raw: unknown): EinteilungStage | undefined {
  if (!isRecord(raw)) return undefined;
  const funktion = cleanString(raw.funktion);
  if (!funktion) return undefined;
  const stage: EinteilungStage = {
    funktion,
    qualifications: sanitizeRankList(raw.qualifications),
  };
  if (isRequirement(funktion)) {
    // Eine Anforderung hat einen Namen, aber weder EL-Regeln noch „ersetzt".
    stage.requirement =
      cleanString(raw.requirement)?.slice(0, REQUIREMENT_MAX_LENGTH) ?? REQUIREMENT_DEFAULT_NAME;
    const dispatchOrderIds = uniqueNames(raw.dispatchOrderIds);
    if (dispatchOrderIds.length) stage.dispatchOrderIds = dispatchOrderIds;
    return stage;
  }
  if (raw.oncePerFirecall === true) {
    stage.oncePerFirecall = true;
    const preference = uniqueNames(raw.vehiclePreference);
    if (preference.length) stage.vehiclePreference = preference;
  }
  const replaces = uniqueNames(
    typeof raw.replaces === 'string' ? [raw.replaces] : raw.replaces,
  ).filter((id) => id !== funktion);
  if (replaces.length) stage.replaces = replaces;
  const dispatchOrderIds = uniqueNames(raw.dispatchOrderIds);
  if (dispatchOrderIds.length) stage.dispatchOrderIds = dispatchOrderIds;
  return stage;
}

function sanitizePosition(raw: unknown, stageFunktionen: ReadonlySet<string>): VehiclePosition | undefined {
  if (!isRecord(raw)) return undefined;
  const funktion = cleanString(raw.funktion);
  if (!funktion || !stageFunktionen.has(funktion)) return undefined;
  const position: VehiclePosition = { funktion };
  const count = boundedInt(raw.count, 1, MAX_POSITION_COUNT);
  if (count !== undefined && count > 1) position.count = count;
  const qualifications = sanitizeRankList(raw.qualifications);
  if (qualifications.length) position.qualifications = qualifications;
  return position;
}

function sanitizeVehicle(raw: unknown, stageFunktionen: ReadonlySet<string>): VehicleRules | undefined {
  if (!isRecord(raw)) return undefined;
  const vehicleName = cleanString(raw.vehicleName);
  if (!vehicleName) return undefined;
  const vehicle: VehicleRules = {
    vehicleName,
    positions: Array.isArray(raw.positions)
      ? raw.positions
          .map((p) => sanitizePosition(p, stageFunktionen))
          .filter((p): p is VehiclePosition => !!p)
      : [],
  };
  const seats = boundedInt(raw.seats, 1, MAX_SEATS);
  if (seats !== undefined) vehicle.seats = seats;
  const minCrew = boundedInt(raw.minCrew, 1, MAX_SEATS);
  if (minCrew !== undefined) vehicle.minCrew = minCrew;
  const seatQualifications = sanitizeRankList(raw.seatQualifications);
  if (seatQualifications.length) vehicle.seatQualifications = seatQualifications;
  return vehicle;
}

/** Regeln aus Firestore oder dem Browser bereinigen, auch eine leere Liste. */
export function sanitizeEinteilungRules(stored: unknown): EinteilungRules {
  if (!isRecord(stored)) return { stages: [], vehicles: [] };
  const stages: EinteilungStage[] = [];
  for (const raw of Array.isArray(stored.stages) ? stored.stages : []) {
    const stage = sanitizeStage(raw);
    if (stage && !stages.some((s) => s.funktion === stage.funktion)) stages.push(stage);
  }
  const stageFunktionen = new Set(stages.map((s) => s.funktion));
  const vehicles: VehicleRules[] = [];
  for (const raw of Array.isArray(stored.vehicles) ? stored.vehicles : []) {
    const vehicle = sanitizeVehicle(raw, stageFunktionen);
    if (vehicle && !vehicles.some((v) => v.vehicleName === vehicle.vehicleName)) {
      vehicles.push(vehicle);
    }
  }
  let dispatchOrders = sanitizeDispatchOrders(stored.dispatchOrders);
  // Früher eine einzige Reihenfolge: wird zur Regel für alle.
  const legacyOrder = uniqueNames(stored.vehicleOrder);
  if (!dispatchOrders.length && legacyOrder.length) {
    dispatchOrders = [{ id: 'standard', name: 'Standard', levels: [], vehicles: legacyOrder }];
  }
  const hiddenRecipients = sanitizeHiddenRecipients(stored.hiddenRecipients);
  return {
    stages,
    vehicles,
    ...(dispatchOrders.length ? { dispatchOrders } : {}),
    ...(hiddenRecipients.length ? { hiddenRecipients } : {}),
  };
}

/** Regeln für den Vorschlag; `undefined` ohne Dokument oder ohne Stufe. */
export function resolveEinteilungRules(stored: unknown): EinteilungRules | undefined {
  const rules = sanitizeEinteilungRules(stored);
  return rules.stages.length ? rules : undefined;
}

/**
 * Für Firestore: bereinigt und ohne `undefined`-Felder — der Browser-Client
 * schreibt ohne `ignoreUndefinedProperties`, der Admin-SDK ebenso nicht.
 */
export function toStoredEinteilungRules(rules: unknown): EinteilungRules {
  return JSON.parse(JSON.stringify(sanitizeEinteilungRules(rules))) as EinteilungRules;
}

/** Rang einer Person je Kürzel (1–100); ungültige Einträge fallen weg. */
export function sanitizePersonRanks(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const result: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value)) {
    const shortForm = key.trim();
    const rank = boundedInt(raw, 1, MAX_QUALIFICATION_RANK);
    if (shortForm && rank !== undefined) result[shortForm] = rank;
  }
  return result;
}

/** Alle Kürzel, die in den Regeln schon stehen — auch ohne Alarm auswählbar. */
export function usedShortForms(rules: EinteilungRules): string[] {
  return [
    ...rules.stages.flatMap((s) => s.qualifications),
    ...rules.vehicles.flatMap((v) => [
      ...(v.seatQualifications ?? []),
      ...v.positions.flatMap((p) => p.qualifications ?? []),
    ]),
  ]
    .map((q) => q.shortForm)
    .filter(Boolean);
}
