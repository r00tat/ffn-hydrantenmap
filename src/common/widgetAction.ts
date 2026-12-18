import { isWidgetType, type WidgetType } from './widgetPush';

export const ATEMSCHUTZ_WIDGET_ACTIONS = [
  'abmarsch',
  'druckabfrage',
  'rueckkehr',
  'bereit',
] as const;
export type AtemschutzWidgetAction = (typeof ATEMSCHUTZ_WIDGET_ACTIONS)[number];

/** Was ein Popup erfasst. Alle Felder optional, die Web-App prüft fachlich. */
export interface WidgetActionValues {
  zeitpunkt?: string;
  druck?: number;
  amZiel?: boolean;
  rueckzug?: boolean;
  bemerkung?: string;
  auftrag?: string;
  einsatzziel?: string;
}

export interface WidgetActionRequest {
  id: string;
  type: WidgetType;
  firecallId: string;
  action: AtemschutzWidgetAction;
  targetId: string;
  values: WidgetActionValues;
}

export interface WidgetActionResult {
  id: string;
  ok: boolean;
  message?: string;
}

const STRING_VALUES = ['zeitpunkt', 'bemerkung', 'auftrag', 'einsatzziel'] as const;
const BOOLEAN_VALUES = ['amZiel', 'rueckzug'] as const;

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
  if (!isSafeId(r.firecallId) || !isSafeId(r.targetId)) return undefined;
  if (!(ATEMSCHUTZ_WIDGET_ACTIONS as readonly string[]).includes(r.action as string)) {
    return undefined;
  }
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
  return {
    id: r.id,
    type: r.type,
    firecallId: r.firecallId,
    action: r.action as AtemschutzWidgetAction,
    targetId: r.targetId,
    values,
  };
}
