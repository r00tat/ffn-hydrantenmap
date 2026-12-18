/**
 * Datennachrichten an die Widgets der Android-App (FCM, `WidgetFcmService.kt`).
 * Die Nutzlast steht als JSON in `payload`, weil FCM-Daten nur Strings kennen.
 */
export const WIDGET_TYPES = ['atemschutz'] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

export function isWidgetType(value: unknown): value is WidgetType {
  return typeof value === 'string' && (WIDGET_TYPES as readonly string[]).includes(value);
}

export interface WidgetPushData {
  [key: string]: string;
  type: WidgetType;
  firecallId: string;
  /** JSON des Stands, fehlt bei `revoked`. */
  payload: string;
  /** `'1'`, wenn der Benutzer keinen Zugriff mehr hat. */
  revoked: string;
}

/** Höchstens so viele Trupps je Nachricht — FCM-Daten dürfen 4 KB nicht übersteigen. */
export const MAX_WIDGET_TRUPPS = 8;
