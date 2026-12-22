import { Capacitor } from '@capacitor/core';
import {
  LocalNotifications,
  type LocalNotificationSchema,
} from '@capacitor/local-notifications';

/**
 * Geplante Benachrichtigungen beim Betriebssystem — in der Android- und iOS-App.
 *
 * Im Browser bleibt einer Seite nur der eigene Zeitgeber, und der läuft nur,
 * solange die Seite lebt. Das Betriebssystem dagegen löst eine hinterlegte
 * Benachrichtigung auch bei gesperrtem Bildschirm und geschlossener App aus —
 * und braucht dafür kein Netz. Für die Atemschutzwarnungen offline ist das der
 * einzige Weg, der den gesperrten Bildschirm erreicht.
 *
 * **Hinter einer Laufzeitprüfung:** Die App lädt ihre Seiten vom Server
 * (`server.url` in `capacitor/capacitor.config.ts`). Eine ältere installierte
 * App ohne das native Plugin `@capacitor/local-notifications` bekommt also
 * denselben Code — dort meldet `Capacitor.isPluginAvailable` `false`, und jeder
 * Aufruf hier ist ein No-op. Im Browser ebenso: Die Web-Implementierung des
 * Plugins kann nichts planen, was eine geschlossene Seite überlebt.
 */

const PLUGIN_NAME = 'LocalNotifications';

/** Wichtigkeit `IMPORTANCE_HIGH`/`MAX` (5): Heads-up, Ton, Vibration. */
const IMPORTANCE_MAX = 5;
/** `VISIBILITY_PUBLIC` (1): voller Text auf dem Sperrbildschirm. */
const VISIBILITY_PUBLIC = 1;

export interface NativeNotificationChannel {
  /** Kennung des Android-Kanals. Einmal angelegt, sind Ton und Wichtigkeit fest. */
  id: string;
  /** Erscheint in den Android-Einstellungen der App. */
  name: string;
  description?: string;
}

export interface NativeScheduledNotification {
  /** Stabiler Schlüssel; gleicher Schlüssel ersetzt die frühere Planung. */
  key: string;
  at: Date;
  title: string;
  body: string;
  /** Wohin ein Tipp auf die Benachrichtigung führen soll. */
  url?: string;
}

/**
 * Ob die App Benachrichtigungen auf die Minute genau auslösen darf
 * („Alarme & Erinnerungen", Android 12+).
 *
 * `unavailable`: kein natives Plugin (Browser oder ältere App).
 */
export type ExactAlarmState = 'granted' | 'denied' | 'prompt' | 'unavailable';

/**
 * Channels and the exact alarm setting exist on Android only; on iOS the plugin
 * rejects both calls. iOS always fires on time once notifications are allowed.
 */
function isAndroid(): boolean {
  return Capacitor.getPlatform() === 'android';
}

/**
 * Android takes sound and importance from the channel. iOS needs them on each
 * notification and stays silent without `sound`. `timeSensitive` breaks through
 * a focus mode (entitlement in `App.entitlements`).
 */
const IOS_ALERT = { sound: 'default', interruptionLevel: 'timeSensitive' } as const;

/** Je Gruppe: Schlüssel → Signatur der zuletzt geplanten Benachrichtigung. */
const scheduled = new Map<string, Map<string, string>>();
const createdChannels = new Set<string>();
/** Groups whose leftovers from before the page was (re)loaded are cancelled. */
const tidiedGroups = new Set<string>();
/** The last sync of each group; the next one waits for it. */
const syncQueues = new Map<string, Promise<void>>();
let exactState: ExactAlarmState | undefined;
const exactListeners = new Set<() => void>();

export function isNativeLocalNotificationsAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(PLUGIN_NAME);
  } catch {
    return false;
  }
}

/**
 * Positive 31-Bit-Kennung aus einem Schlüssel (FNV-1a). Android verlangt eine
 * `int`-Kennung; dieselbe Kennung ersetzt eine geplante Benachrichtigung.
 */
export function notificationIdFor(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 1 || 1;
}

function signature(item: NativeScheduledNotification, exact: boolean): string {
  return `${item.at.getTime()}|${item.title}|${item.body}|${item.url ?? ''}|${exact}`;
}

function setExactState(next: ExactAlarmState): ExactAlarmState {
  if (next !== exactState) {
    exactState = next;
    for (const listener of exactListeners) listener();
  }
  return next;
}

function toExactState(value: string | undefined): ExactAlarmState {
  if (value === 'granted') return 'granted';
  if (value === 'denied') return 'denied';
  return 'prompt';
}

/**
 * Die Erlaubnis für exakte Alarme beim Betriebssystem nachlesen.
 *
 * Nötig, wenn der Benutzer aus den Systemeinstellungen zurückkommt: Android
 * meldet die Änderung nicht von sich aus an die WebView.
 */
export async function refreshExactAlarmState(): Promise<ExactAlarmState> {
  if (!isNativeLocalNotificationsAvailable()) return setExactState('unavailable');
  if (!isAndroid()) return setExactState('granted');
  try {
    const { exact_alarm } = await LocalNotifications.checkExactNotificationSetting();
    return setExactState(toExactState(exact_alarm));
  } catch (err) {
    // Vor Android 12 gibt es die Einstellung nicht — dort ist jeder Alarm
    // ohnehin erlaubt.
    console.warn('exact alarm check failed', err);
    return setExactState('granted');
  }
}

/** Der gemerkte Zustand; liest beim ersten Aufruf beim Betriebssystem nach. */
export async function getExactAlarmState(): Promise<ExactAlarmState> {
  return exactState ?? refreshExactAlarmState();
}

/** Für `useSyncExternalStore`: der zuletzt gelesene Zustand, ohne nachzulesen. */
export function peekExactAlarmState(): ExactAlarmState | undefined {
  return exactState;
}

export function subscribeExactAlarmState(listener: () => void): () => void {
  exactListeners.add(listener);
  return () => {
    exactListeners.delete(listener);
  };
}

/**
 * Den Benutzer in die Systemeinstellung „Alarme & Erinnerungen" führen — nur
 * als Handlung, nie beim Laden.
 *
 * Danach wird alles neu geplant, damit bereits unscharf hinterlegte Warnungen
 * exakt werden.
 */
export async function requestExactAlarms(): Promise<ExactAlarmState> {
  if (!isNativeLocalNotificationsAvailable()) return setExactState('unavailable');
  if (!isAndroid()) return setExactState('granted');
  try {
    const { exact_alarm } = await LocalNotifications.changeExactNotificationSetting();
    const next = setExactState(toExactState(exact_alarm));
    if (next === 'granted') scheduled.clear();
    return next;
  } catch (err) {
    console.warn('exact alarm request failed', err);
    return refreshExactAlarmState();
  }
}

async function ensureChannel(channel: NativeNotificationChannel): Promise<void> {
  if (!isAndroid() || createdChannels.has(channel.id)) return;
  // `createChannel` überschreibt auf Android nur Name und Beschreibung eines
  // bestehenden Kanals; Wichtigkeit und Ton bleiben, wie der Benutzer sie
  // eingestellt hat. Erneutes Anlegen bei jedem Start ist deshalb harmlos.
  await LocalNotifications.createChannel({
    id: channel.id,
    name: channel.name,
    description: channel.description,
    importance: IMPORTANCE_MAX,
    visibility: VISIBILITY_PUBLIC,
    vibration: true,
    lights: true,
  });
  createdChannels.add(channel.id);
}

/**
 * After a reload `scheduled` is empty, but the system still holds what the old
 * page scheduled. Without this a team that has returned meanwhile would still
 * be warned.
 */
async function cancelLeftovers(group: string, keep: Set<number>): Promise<void> {
  if (tidiedGroups.has(group)) return;
  tidiedGroups.add(group);
  try {
    const { notifications } = await LocalNotifications.getPending();
    const leftovers = notifications
      .filter(
        (n) =>
          (n.extra as { group?: unknown } | undefined)?.group === group && !keep.has(n.id),
      )
      .map(({ id }) => ({ id }));
    if (leftovers.length > 0) await LocalNotifications.cancel({ notifications: leftovers });
  } catch (err) {
    tidiedGroups.delete(group);
    console.warn('cancelling old notifications failed', err);
  }
}

/**
 * Gleicht die geplanten Benachrichtigungen einer Gruppe mit `items` ab:
 * Neues und Geändertes wird geplant, Weggefallenes storniert, Unverändertes
 * nicht angefasst (der Aufrufer ruft das in jedem Sekundentakt auf).
 *
 * **Exakt nur mit Erlaubnis.** Das Plugin öffnet bei `isExactNotification:
 * true` ohne Erlaubnis bei jedem `schedule()` die Systemeinstellungen — bei
 * einem Abgleich im Sekundentakt wäre die App unbedienbar. Ohne Erlaubnis wird
 * deshalb unscharf geplant; die Seite bietet die Erlaubnis als Knopf an
 * (`requestExactAlarms`).
 *
 * Fehler des Plugins — fehlende Erlaubnis etwa — werden nur geloggt: Die
 * Warnung steht ohnehin auf der Seite.
 *
 * One sync per group at a time: an overtaken one would cancel by its outdated
 * list what the newer one has just scheduled under the same ID.
 */
export function syncNativeNotifications(
  group: string,
  items: NativeScheduledNotification[],
  channel: NativeNotificationChannel,
): Promise<void> {
  const run = (syncQueues.get(group) ?? Promise.resolve())
    .then(() => runSync(group, items, channel))
    .catch((err) => console.warn('native local notifications failed', err));
  syncQueues.set(group, run);
  return run;
}

async function runSync(
  group: string,
  items: NativeScheduledNotification[],
  channel: NativeNotificationChannel,
): Promise<void> {
  if (!isNativeLocalNotificationsAvailable()) return;
  // Nach dem ersten Mal aus dem Speicher; die Erlaubnis gehört zur Signatur,
  // damit eine nachträglich erteilte alles exakt neu planen lässt.
  const exact = (await getExactAlarmState()) === 'granted';
  const previous = scheduled.get(group) ?? new Map<string, string>();
  const next = new Map<string, string>();
  const toSchedule: LocalNotificationSchema[] = [];

  for (const item of items) {
    const sig = signature(item, exact);
    next.set(item.key, sig);
    if (previous.get(item.key) === sig) continue;
    toSchedule.push({
      id: notificationIdFor(item.key),
      title: item.title,
      body: item.body,
      schedule: { at: item.at, allowWhileIdle: true },
      extra: { group, ...(item.url ? { url: item.url } : {}) },
      group,
      channelId: channel.id,
      autoCancel: true,
      foreground: true,
      isExactNotification: exact,
      ...(isAndroid() ? {} : IOS_ALERT),
    });
  }
  const toCancel = [...previous.keys()]
    .filter((key) => !next.has(key))
    .map((key) => ({ id: notificationIdFor(key) }));

  scheduled.set(group, next);
  await cancelLeftovers(group, new Set([...next.keys()].map(notificationIdFor)));
  try {
    if (toCancel.length > 0) {
      await LocalNotifications.cancel({ notifications: toCancel });
    }
    if (toSchedule.length > 0) {
      await ensureChannel(channel);
      await LocalNotifications.schedule({ notifications: toSchedule });
    }
  } catch (err) {
    // Beim nächsten Abgleich erneut versuchen.
    scheduled.set(group, previous);
    console.warn('native local notifications failed', err);
  }
}

/**
 * Nur Pfade der eigenen App: Die Adresse steht in der Benachrichtigung und
 * kommt damit aus Daten, die nicht nur die App selbst schreibt.
 */
function isAppPath(url: unknown): url is string {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//');
}

/**
 * Ein Tipp auf eine Benachrichtigung öffnet die App; ohne diesen Listener
 * landete der Benutzer auf der zuletzt offenen Seite statt bei dem Trupp, um
 * den es geht. Gibt eine Funktion zum Abmelden zurück.
 */
export async function addNativeNotificationTapListener(
  onUrl: (url: string) => void,
): Promise<() => void> {
  if (!isNativeLocalNotificationsAvailable()) return () => {};
  const handle = await LocalNotifications.addListener(
    'localNotificationActionPerformed',
    (action) => {
      const url = (action.notification.extra as { url?: unknown } | undefined)?.url;
      if (isAppPath(url)) onUrl(url);
    },
  );
  return () => {
    void handle.remove();
  };
}

/** Nur für Tests. */
export function resetNativeLocalNotificationsForTests(): void {
  scheduled.clear();
  createdChannels.clear();
  tidiedGroups.clear();
  syncQueues.clear();
  exactState = undefined;
  exactListeners.clear();
}
