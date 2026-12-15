import type { MetadataRoute } from 'next';
import { appIconPath, withEnvironmentPrefix } from '../common/appEnvironment';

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
    // Seite, auf der er angelegt wurde. Für das Tablet der Einteilung gibt es
    // deshalb einen Shortcut: lange auf das App-Icon tippen und ihn als eigenes
    // Icon ablegen. /einteilung folgt selbst immer dem aktuellen Einsatz.
    shortcuts: [
      {
        name: 'Fahrzeugeinteilung',
        short_name: 'Einteilung',
        description: 'Fahrzeugeinteilung des aktuellen Einsatzes',
        url: '/einteilung',
        icons: [
          { src: appIconPath('icon-192.png'), sizes: '192x192', type: 'image/png' },
        ],
      },
    ],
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
