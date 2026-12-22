import { Capacitor, registerPlugin } from '@capacitor/core';
import type { FirecallArt } from '../common/firecallArt';
import type { LaunchMenuSection } from '../common/launchMenu';
import { parseTimestamp } from '../common/time-format';
import type { WidgetActionResult } from '../common/widgetAction';
import type { Firecall } from '../components/firebase/firestore';

/**
 * Startbildschirm der Android-App: Einsatz-Widget und angeheftete Shortcuts
 * (natives Plugin `HomeScreen`, `HomeScreenPlugin.kt`).
 *
 * **Hinter einer Laufzeitprüfung:** Die App lädt ihre Seiten vom Server. Eine
 * ältere installierte App ohne das Plugin bekommt denselben Code — dort meldet
 * `Capacitor.isPluginAvailable` `false`, und jeder Aufruf hier ist ein No-op.
 * Im Browser ebenso.
 */

const PLUGIN_NAME = 'HomeScreen';

/**
 * Was das Einsatz-Widget anzeigt. Zeiten als Millisekunden: Android liest
 * so keine Datumstexte, und die alten deutschen Schreibweisen am Einsatz
 * (`DD.MM.YYYY HH:mm:ss`) bleiben auf der TS-Seite (`parseTimestamp`).
 */
export interface EinsatzWidgetSnapshot {
  id: string;
  name: string;
  art: FirecallArt;
  group?: string;
  description: string;
  dateMs?: number;
  abrueckenMs?: number;
  /**
   * Datenbank für die Aktualisierung aus dem Widget heraus — wie beim
   * Live-Standort kennt der native Teil sie sonst nicht.
   */
  firestoreDb: string;
}

export interface PinShortcutOptions {
  /** Stabile Kennung; erneutes Anheften desselben Ziels ersetzt den Shortcut. */
  id: string;
  label: string;
  /** Pfad der eigenen Seite, etwa `/fahrtenbuch/ffnd/abc`. */
  path: string;
}

export interface WidgetRegistration {
  installationId: string;
  /** Leer, solange FCM noch keinen Token geliefert hat. */
  token: string;
  widgets: string[];
  /** Sent by the iOS app only; the server takes a missing value as Android. */
  platform?: string;
}

interface HomeScreenPlugin {
  updateEinsatz(snapshot: EinsatzWidgetSnapshot): Promise<void>;
  isPinShortcutSupported(): Promise<{ supported: boolean }>;
  pinShortcut(options: PinShortcutOptions): Promise<void>;
  updateLaunchMenu(menu: { sections: LaunchMenuSection[] }): Promise<void>;
  getWidgetRegistration(): Promise<WidgetRegistration>;
  updateAtemschutz(state: { state: unknown }): Promise<void>;
  updateZusagen(state: { state: unknown }): Promise<void>;
  updateAtemschutzHints(hints: { hints: unknown }): Promise<void>;
  completeWidgetAction(result: WidgetActionResult): Promise<void>;
  takePendingWidgetAction(): Promise<{ request?: unknown }>;
  addListener(
    event: 'widgetAction',
    listener: (request: unknown) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    event: 'widgetRegistrationChanged',
    listener: () => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const HomeScreen = registerPlugin<HomeScreenPlugin>(PLUGIN_NAME);

export function isHomeScreenAvailable(): boolean {
  return available();
}

function available(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(PLUGIN_NAME);
}

function toMillis(value?: string): number | undefined {
  return parseTimestamp(value)?.valueOf();
}

export function toEinsatzWidgetSnapshot(
  firecall: Firecall | undefined,
  firestoreDb: string,
): EinsatzWidgetSnapshot | undefined {
  if (!firecall?.id || firecall.id === 'unknown') return undefined;
  return {
    id: firecall.id,
    name: firecall.name,
    art: firecall.art ?? 'einsatz',
    group: firecall.group,
    description: firecall.description ?? '',
    dateMs: toMillis(firecall.date),
    abrueckenMs: toMillis(firecall.abruecken),
    firestoreDb,
  };
}

/** Übergibt den aktuellen Einsatz an das Widget. Ohne Plugin ein No-op. */
export async function updateEinsatzWidget(
  snapshot: EinsatzWidgetSnapshot,
): Promise<void> {
  if (!available()) return;
  await HomeScreen.updateEinsatz(snapshot);
}

/** Ob der Launcher angeheftete Shortcuts annimmt. */
export async function isPinShortcutSupported(): Promise<boolean> {
  if (!available()) return false;
  try {
    return (await HomeScreen.isPinShortcutSupported()).supported;
  } catch {
    return false;
  }
}

/** Fragt den Launcher, einen Shortcut auf den Startbildschirm zu legen. */
export async function pinShortcut(options: PinShortcutOptions): Promise<void> {
  if (!available()) return;
  await HomeScreen.pinShortcut(options);
}

/**
 * Übergibt das Menü als Auswahl des Schnellstart-Widgets. Ohne Plugin ein
 * No-op; eine App, die das Plugin, aber noch nicht diese Methode kennt,
 * lehnt ab — das schluckt der Aufrufer.
 */
export async function updateLaunchMenu(sections: LaunchMenuSection[]): Promise<void> {
  if (!available()) return;
  await HomeScreen.updateLaunchMenu({ sections });
}

/** Registrierung des Geräts für die Widget-Nachrichten; ohne Plugin `undefined`. */
export async function getWidgetRegistration(): Promise<WidgetRegistration | undefined> {
  if (!available()) return undefined;
  try {
    return await HomeScreen.getWidgetRegistration();
  } catch {
    return undefined; // ältere App ohne die Methode
  }
}

export async function updateAtemschutzWidget(state: unknown): Promise<void> {
  if (!available()) return;
  await HomeScreen.updateAtemschutz({ state });
}

/**
 * Vorschläge für das Popup „Neuer Trupp" (`AtemschutzHints`), nur aus der
 * offenen App. Eine ältere App ohne die Methode lehnt ab — das schluckt der
 * Aufrufer.
 */
export async function updateAtemschutzHints(hints: unknown): Promise<void> {
  if (!available()) return;
  await HomeScreen.updateAtemschutzHints({ hints });
}

/**
 * Übergibt den Stand des Zusagen-Widgets (`ZusagenWidgetState`) aus der
 * offenen App. Ohne Plugin ein No-op; eine ältere App ohne die Methode lehnt
 * ab — das schluckt der Aufrufer.
 */
export async function updateZusagenWidget(state: unknown): Promise<void> {
  if (!available()) return;
  await HomeScreen.updateZusagen({ state });
}

export async function completeWidgetAction(result: WidgetActionResult): Promise<void> {
  if (!available()) return;
  await HomeScreen.completeWidgetAction(result);
}

export async function takePendingWidgetAction(): Promise<unknown> {
  if (!available()) return undefined;
  try {
    return (await HomeScreen.takePendingWidgetAction()).request;
  } catch {
    return undefined;
  }
}

/** Meldet Aufträge der Widget-Popups; gibt die Abmeldung zurück. */
export function onWidgetAction(listener: (request: unknown) => void): () => void {
  if (!available()) return () => {};
  const handle = HomeScreen.addListener('widgetAction', listener);
  return () => {
    void handle.then((h) => h.remove());
  };
}

export function onWidgetRegistrationChanged(listener: () => void): () => void {
  if (!available()) return () => {};
  const handle = HomeScreen.addListener('widgetRegistrationChanged', listener);
  return () => {
    void handle.then((h) => h.remove());
  };
}
