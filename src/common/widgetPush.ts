/**
 * Datennachrichten an die Widgets der Android-App (FCM, `WidgetFcmService.kt`).
 * Die Nutzlast steht als JSON in `payload`, weil FCM-Daten nur Strings kennen.
 */
export const WIDGET_TYPES = ['atemschutz', 'zusagen'] as const;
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

/**
 * Obergrenze für eine Widget-Nachricht in Bytes. FCM erlaubt 4096 für alle
 * Daten zusammen; der Rest ist Reserve für Schlüssel und Kodierung.
 */
export const WIDGET_PUSH_MAX_BYTES = 3800;

/**
 * Größe der Nachricht, wie sie `sendWidgetUpdate` verschickt — gemessen wie
 * dort (JSON der ganzen Datenmenge, `payload` als eingebetteter Text). Das
 * zählt die Escapes doppelt und liegt damit sicher über der echten Größe.
 */
export function widgetPushBytes(type: WidgetType, firecallId: string, payload: unknown): number {
  const data: WidgetPushData = {
    type,
    firecallId,
    payload: JSON.stringify(payload),
    revoked: '',
  };
  return new TextEncoder().encode(JSON.stringify(data)).length;
}
