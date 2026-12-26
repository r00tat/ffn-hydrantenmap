import { isWidgetType, type WidgetType } from './widgetPush';

export const ATEMSCHUTZ_WIDGET_ACTIONS = [
  'abmarsch',
  'druckabfrage',
  'rueckkehr',
  'bereit',
  'anlegen',
  'beenden',
  'assp',
] as const;
export type AtemschutzWidgetAction = (typeof ATEMSCHUTZ_WIDGET_ACTIONS)[number];

/**
 * Aufträge des Zusagen-Widgets (docs/startbildschirm.md): Person einteilen,
 * Fahrzeug per Liste besetzen, Vorschlag und Aktualisieren. Die beiden letzten
 * haben kein Ziel (`targetId` leer).
 */
export const ZUSAGEN_WIDGET_ACTIONS = ['assign', 'setVehicle', 'propose', 'refresh'] as const;
export type ZusagenWidgetAction = (typeof ZUSAGEN_WIDGET_ACTIONS)[number];

export type WidgetAction = AtemschutzWidgetAction | ZusagenWidgetAction;

const ACTIONS_BY_TYPE: Record<WidgetType, readonly string[]> = {
  atemschutz: ATEMSCHUTZ_WIDGET_ACTIONS,
  zusagen: ZUSAGEN_WIDGET_ACTIONS,
};

/** Aufträge ohne Ziel: `targetId` ist leer. */
const UNTARGETED_ACTIONS: readonly string[] = ['propose', 'refresh', 'anlegen'];

/** Mehr Personen kann ein Fahrzeug nicht haben; die Grenze hält nur Müll fern. */
export const MAX_WIDGET_PERSON_IDS = 100;
/** Längste Funktions-ID, die ein Auftrag tragen darf. */
const MAX_FUNKTION_LENGTH = 100;
/** Mehr Namen fasst ein Trupp nicht (`MAX_TRUPP_MITGLIEDER`). */
const MAX_WIDGET_MITGLIEDER = 4;
/** Längster Name eines Mitglieds aus dem Popup. */
const MAX_WIDGET_NAME_LENGTH = 100;

/** Was ein Popup erfasst. Alle Felder optional, die Web-App prüft fachlich. */
export interface WidgetActionValues {
  zeitpunkt?: string;
  druck?: number;
  amZiel?: boolean;
  rueckzug?: boolean;
  /** Breathing air is off (`start`) or on again (`ende`), sent by the watch. */
  pause?: 'start' | 'ende';
  bemerkung?: string;
  auftrag?: string;
  einsatzziel?: string;
  /** Zusagen `assign`: Ziel-Fahrzeug, `''` = nicht eingeteilt. */
  vehicleId?: string;
  /** Zusagen `assign`: Funktion; fehlt = ohne Funktion. */
  funktion?: string;
  /** Zusagen `setVehicle`: alle, die danach auf dem Fahrzeug sitzen. */
  personIds?: string[];
  /**
   * Zusagen `setVehicle`: alle, die in der Liste zu sehen waren. Abgenommen
   * wird nur, wer hier steht und in `personIds` fehlt; fehlt das Feld,
   * niemand (`planSetVehicle`).
   */
  shownIds?: string[];
  /** Atemschutz `anlegen`: Felder des neuen Trupps wie im Dialog. */
  truppName?: string;
  feuerwehr?: string;
  mitglieder?: string[];
  entsendetAn?: string;
  /**
   * `anlegen` by the watch: a team without names, called "Trupp 1", "Trupp 2" …
   * The request id becomes the document id (docs/wear-os.md).
   */
  quick?: boolean;
}

export interface WidgetActionRequest {
  id: string;
  type: WidgetType;
  firecallId: string;
  action: WidgetAction;
  /** Leer bei Aufträgen ohne Ziel (`propose`, `refresh`). */
  targetId: string;
  values: WidgetActionValues;
}

export interface WidgetActionResult {
  id: string;
  ok: boolean;
  message?: string;
}

const STRING_VALUES = [
  'zeitpunkt',
  'bemerkung',
  'auftrag',
  'einsatzziel',
  'truppName',
  'feuerwehr',
  'entsendetAn',
] as const;
const BOOLEAN_VALUES = ['amZiel', 'rueckzug', 'quick'] as const;

function isSafeId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !value.includes('/') &&
    value !== '.' &&
    value !== '..'
  );
}

/** Prüft einen Auftrag aus dem nativen Teil; unbrauchbar → `undefined`. */
export function parseWidgetActionRequest(raw: unknown): WidgetActionRequest | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (!isSafeId(r.id) || !isWidgetType(r.type)) return undefined;
  if (!isSafeId(r.firecallId)) return undefined;
  if (typeof r.action !== 'string' || !ACTIONS_BY_TYPE[r.type].includes(r.action)) {
    return undefined;
  }
  const untargeted = UNTARGETED_ACTIONS.includes(r.action);
  const targetId = untargeted ? '' : r.targetId;
  if (!untargeted && !isSafeId(targetId)) return undefined;
  const source = (r.values && typeof r.values === 'object' ? r.values : {}) as Record<
    string,
    unknown
  >;
  const values: WidgetActionValues = {};
  if (typeof source.druck === 'number' && Number.isFinite(source.druck)) {
    values.druck = source.druck;
  }
  for (const key of STRING_VALUES) {
    if (typeof source[key] === 'string') values[key] = source[key] as string;
  }
  for (const key of BOOLEAN_VALUES) {
    if (typeof source[key] === 'boolean') values[key] = source[key] as boolean;
  }
  if (source.pause === 'start' || source.pause === 'ende') {
    values.pause = source.pause;
  } else if (source.pause !== undefined) {
    return undefined;
  }
  if (source.vehicleId === '' || isSafeId(source.vehicleId)) {
    values.vehicleId = source.vehicleId as string;
  } else if (source.vehicleId !== undefined) {
    return undefined;
  }
  if (
    typeof source.funktion === 'string' &&
    source.funktion.trim() &&
    source.funktion.length <= MAX_FUNKTION_LENGTH
  ) {
    values.funktion = source.funktion;
  }
  if (source.mitglieder !== undefined) {
    const names = source.mitglieder;
    if (
      !Array.isArray(names) ||
      names.length > MAX_WIDGET_MITGLIEDER ||
      !names.every((n) => typeof n === 'string' && n.length <= MAX_WIDGET_NAME_LENGTH)
    ) {
      return undefined;
    }
    values.mitglieder = names as string[];
  }
  for (const key of ['personIds', 'shownIds'] as const) {
    const ids = source[key];
    if (ids === undefined) continue;
    if (!Array.isArray(ids) || ids.length > MAX_WIDGET_PERSON_IDS || !ids.every(isSafeId)) {
      return undefined;
    }
    values[key] = [...new Set(ids as string[])];
  }
  return {
    id: r.id,
    type: r.type,
    firecallId: r.firecallId,
    action: r.action as WidgetAction,
    targetId: targetId as string,
    values,
  };
}
