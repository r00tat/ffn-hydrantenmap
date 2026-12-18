import type { MetadataRoute } from 'next';
import { appIconPath, withEnvironmentPrefix } from '../common/appEnvironment';
import { LAUNCH_TARGETS } from '../common/launchTargets';

/**
 * Als Route statt als statische `manifest.json`, damit `name` und `short_name`
 * die Dev-Kennzeichnung tragen können — der installierte Homescreen-Eintrag
 * heißt dann anders als der der Produktion. Next liefert das Ergebnis unter
 * `/manifest.webmanifest`; darauf zeigt der `<link rel="manifest">` im Layout.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: withEnvironmentPrefix('Einsatzkarte FFN'),
    short_name: withEnvironmentPrefix('Einsatzkarte'),
    theme_color: '#1976d2',
    background_color: '#ffffff',
    display: 'standalone',
    scope: '/',
    start_url: '/',
    // Ein Homescreen-Link aus Chrome wird bei einer installierbaren Seite zur
    // installierten App und startet dann immer mit `start_url` — nie mit der
    // Seite, auf der er angelegt wurde. Deshalb Shortcuts: lange auf das
    // App-Icon tippen und einen davon als eigenes Icon ablegen, etwa die
    // Einteilung für das Tablet. Dieselben Ziele wie in der Android-App
    // (`common/launchTargets.ts`).
    shortcuts: LAUNCH_TARGETS.map((target) => ({
      name: target.name,
      short_name: target.shortName,
      description: target.description,
      url: target.path,
      icons: [
        { src: appIconPath('icon-192.png'), sizes: '192x192', type: 'image/png' },
      ],
    })),
    // Weißer Hintergrund mit farbigem Logo — die Android-App hat das Motiv
    // weiß auf Blau, damit beide auf einem Homescreen unterscheidbar sind.
    icons: [
      {
        src: appIconPath('icon-192.png'),
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: appIconPath('icon-512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: appIconPath('icon-maskable-512.png'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
