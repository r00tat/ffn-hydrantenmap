import { extractAlarmLevel, isStructuredAlarmText } from '../alarmMatch';
import { normalizeName } from '../fahrtenbuch';
import { isInServiceArea, type Position, type ServiceArea } from './serviceArea';

/**
 * Ausrückeordnung je Alarmstufe (docs/einteilung-vorschlag.md, „Ausrückeordnung").
 *
 * Eine Regel nennt, welche Fahrzeuge ausrücken und in welcher Reihenfolge sie
 * besetzt werden. Sie gilt für die genannten Alarmstufen (leer: alle) und für
 * überörtliche, örtliche oder alle Einsätze. Eine Regel ohne Stufen und ohne
 * Merker ist der Standard. Bei mehreren passenden gewinnt die genaueste.
 */
export interface DispatchOrder {
  id: string;
  name: string;
  /** Alarmstufen wie `B3`, `T1`; leer heißt: jede Stufe. */
  levels: string[];
  /** `true` nur überörtlich, `false` nur örtlich, fehlt: beides. */
  ueberoertlich?: boolean;
  /** Fahrzeugnamen, vorne zuerst besetzt. */
  vehicles: string[];
}

/** Was am Einsatz über die passende Regel entscheidet. */
export interface DispatchContext {
  level: string | null;
  ueberoertlich: boolean;
  /**
   * Worauf „überörtlich" beruht: der eigene Ort im Text, das gezeichnete
   * Einsatzgebiet, der Umkreis um das Feuerwehrhaus oder nichts davon.
   */
  basis?: 'text' | 'area' | 'radius' | 'none';
}

/** Wo der Alarm liegt und was das eigene Einsatzgebiet ist. */
export interface DispatchLocation {
  /** Koordinaten des Alarms bzw. des Einsatzes. */
  position?: Position;
  /** Feuerwehrhaus der Gruppe, Mitte des Umkreises. */
  station?: Position;
  area?: ServiceArea;
}

/** Stufen zur Auswahl — dieselben, die `extractAlarmLevel` erkennt. */
export const ALARM_LEVELS = [
  'B1',
  'B2',
  'B3',
  'B4',
  'T1',
  'T2',
  'T3',
  'G1',
  'G2',
  'G3',
  'BMA',
  'BOOT',
] as const;

/**
 * Alarmstufe und „überörtlich". Der Aufbau eines LSZ-Texts hinter der Stufe
 * ist nicht fest (`alarmMatch.ts`): Der Ort steht an wechselnder Stelle, bei
 * einer BMA mit Objektname oft gar nicht. Deshalb:
 *
 * 1. Steht die alarmierte Feuerwehr (erstes Segment) hinter der Stufe noch
 *    einmal im Text, ist der Einsatz örtlich.
 * 2. Sonst entscheiden die Koordinaten: im gezeichneten Einsatzgebiet, ohne
 *    Polygon im Umkreis um das Feuerwehrhaus (`serviceArea.ts`).
 * 3. Ohne Koordinaten gilt der Einsatz als örtlich — in der Einteilung lässt
 *    sich das umschalten.
 */
export function dispatchContext(
  alarmText: string,
  location: DispatchLocation = {},
): DispatchContext {
  const text = alarmText ?? '';
  const level = extractAlarmLevel(text);
  if (text && isStructuredAlarmText(text)) {
    const segments = text.split('/').map((s) => normalizeName(s));
    const own = segments[0];
    const levelIndex = segments.findIndex(
      (s, index) => index >= 2 && level !== null && s === level.toLowerCase(),
    );
    const rest = segments.slice(levelIndex >= 0 ? levelIndex + 1 : 3);
    if (own && rest.some((s) => s === own || s.includes(own))) {
      return { level, ueberoertlich: false, basis: 'text' };
    }
  }
  const { position, station, area } = location;
  if (position && station) {
    const usesPolygon = (area?.polygon?.length ?? 0) >= 3;
    return {
      level,
      ueberoertlich: !isInServiceArea(position, area, station),
      basis: usesPolygon ? 'area' : 'radius',
    };
  }
  return { level, ueberoertlich: false, basis: 'none' };
}

function specificity(order: DispatchOrder): number {
  return (order.levels.length ? 2 : 0) + (order.ueberoertlich === undefined ? 0 : 1);
}

function matches(order: DispatchOrder, context: DispatchContext): boolean {
  if (order.levels.length && (!context.level || !order.levels.includes(context.level))) {
    return false;
  }
  return order.ueberoertlich === undefined || order.ueberoertlich === context.ueberoertlich;
}

/** Die passende Regel: die genaueste, bei Gleichstand die obere. */
export function selectDispatchOrder(
  orders: readonly DispatchOrder[],
  context: DispatchContext,
): DispatchOrder | undefined {
  let best: DispatchOrder | undefined;
  for (const order of orders) {
    if (!matches(order, context)) continue;
    if (!best || specificity(order) > specificity(best)) best = order;
  }
  return best;
}

/**
 * In der Reihenfolge einer Ausrückeordnung: ihre Fahrzeuge vorne, wie dort
 * gereiht, die übrigen danach in ihrer bisherigen Reihenfolge.
 */
export function sortByDispatchOrder<T>(
  items: readonly T[],
  nameOf: (item: T) => string,
  order: Pick<DispatchOrder, 'vehicles'> | undefined,
): T[] {
  if (!order?.vehicles.length) return [...items];
  const rank = (item: T) => {
    const index = order.vehicles.indexOf(nameOf(item));
    return index < 0 ? order.vehicles.length : index;
  };
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
    .map(({ item }) => item);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function uniqueStrings(value: unknown, transform: (s: string) => string = (s) => s): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const cleaned = transform(raw.trim());
    if (cleaned && !result.includes(cleaned)) result.push(cleaned);
  }
  return result;
}

/** Neue ID für eine Regel, eindeutig unter den vorhandenen. */
export function newDispatchOrderId(existing: readonly string[]): string {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 10);
    if (!existing.includes(id)) return id;
  }
}

/** Regeln aus Firestore oder dem Browser bereinigen. */
export function sanitizeDispatchOrders(value: unknown): DispatchOrder[] {
  if (!Array.isArray(value)) return [];
  const result: DispatchOrder[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) continue;
    const ids = result.map((o) => o.id);
    const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
    const order: DispatchOrder = {
      id: rawId && !ids.includes(rawId) ? rawId : newDispatchOrderId(ids),
      name: typeof raw.name === 'string' ? raw.name.trim() : '',
      levels: uniqueStrings(raw.levels, (s) => s.toUpperCase()),
      vehicles: uniqueStrings(raw.vehicles),
    };
    if (typeof raw.ueberoertlich === 'boolean') order.ueberoertlich = raw.ueberoertlich;
    result.push(order);
  }
  return result;
}
