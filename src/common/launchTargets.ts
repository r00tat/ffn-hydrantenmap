/**
 * Schnellstart-Ziele: App-Shortcuts der Android-App
 * (`capacitor/android/app/src/main/res/xml/shortcuts.xml`), das
 * Schnellstart-Widget (`LaunchTarget.kt`) und die Shortcuts der installierten
 * PWA (`app/manifest.ts`).
 *
 * Die Android-Seite kann diese Datei nicht lesen und führt die Pfade selbst;
 * `launchTargets.test.ts` hält beide Listen gleich. Die Reihenfolge ist die
 * Rangfolge: Die meisten Launcher zeigen beim langen Tippen nur die ersten
 * vier. Wer mehr braucht, legt das Schnellstart-Widget ab und wählt dort.
 */
export interface LaunchTarget {
  id: string;
  name: string;
  shortName: string;
  description: string;
  /** Pfad der eigenen Seite; `?start=` siehe `launchAction.ts`. */
  path: string;
}

export const LAUNCH_TARGETS: readonly LaunchTarget[] = [
  {
    id: 'assistant',
    name: 'Sprach-Assistent',
    shortName: 'Assistent',
    description: 'Sprach-Assistent auf der Karte des aktuellen Einsatzes starten',
    path: '/map?start=assistant',
  },
  {
    id: 'diary',
    name: 'Neuer Tagebucheintrag',
    shortName: 'Tagebucheintrag',
    description: 'Eintrag im Einsatztagebuch des aktuellen Einsatzes',
    path: '/tagebuch?start=diary',
  },
  {
    id: 'map',
    name: 'Einsatzkarte',
    shortName: 'Karte',
    description: 'Karte des aktuellen Einsatzes',
    path: '/map',
  },
  {
    id: 'einteilung',
    name: 'Fahrzeugeinteilung',
    shortName: 'Einteilung',
    description: 'Fahrzeugeinteilung des aktuellen Einsatzes',
    path: '/einteilung',
  },
  {
    id: 'fahrtenbuch',
    name: 'Fahrtenbuch',
    shortName: 'Fahrtenbuch',
    description: 'Fahrten der Fahrzeuge eintragen',
    path: '/fahrtenbuch',
  },
  {
    id: 'lager',
    name: 'Geräte & Lager',
    shortName: 'Lager',
    description: 'Geräte, Material und Lagerstand',
    path: '/geraete',
  },
];
