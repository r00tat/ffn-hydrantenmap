'use client';

import {
  CacheFirst,
  ExpirationPlugin,
  NetworkOnly,
  registerQuotaErrorCallback,
  RouteHandler,
  RuntimeCaching,
  StaleWhileRevalidate,
  type StrategyHandler,
} from 'serwist';
import { OFFLINE_TILE_CACHE, isOfflineTileUrl } from '../common/offlineTiles';
import {
  createNetworkHealth,
  handleAppShellNavigation,
  handleAppShellRsc,
  isAppShellNavigation,
  isAppShellRscRequest,
  matchInPrecache,
  type NetworkHealth,
} from './appShell';

const oneDayCachePlugin = new ExpirationPlugin({
  maxEntries: 64,
  maxAgeSeconds: 86400,
  purgeOnQuotaError: true,
});

/**
 * Turbopacks Bootstrap-Chunk für `new Worker(new URL(…))`.
 *
 * **Dieser Chunk darf von keiner Regel beantwortet werden.** Turbopack hängt
 * die Konfiguration des Workers bei einem dedizierten `Worker` in das
 * URL-**Fragment** (`#params=…`; nur ein `SharedWorker` bekommt sie als
 * Query-Parameter). Ein Fragment geht nie an den Server: der Service Worker
 * sieht die nackte URL, und sobald er die Anfrage beantwortet — aus dem
 * Precache, aus einem Runtime-Cache oder auch nur durchgereicht —, wird die
 * `location` des Workers aus der Response-URL gesetzt und das Fragment ist weg.
 * Der Bootstrap bricht dann mit „Missing worker bootstrap config" ab, und der
 * Höhenmodell-Worker startet überhaupt nicht.
 *
 * Der Ausweg steht in `index.ts`: ein eigener `fetch`-Listener vor dem von
 * Serwist bricht die Weitergabe für diesen Chunk ab. Ruft niemand
 * `respondWith`, holt der Browser ihn selbst — mit Fragment, genau wie ohne
 * Service Worker.
 *
 * Aus `defaultCache` einzelne Regeln zu entfernen genügt dafür **nicht**: den
 * Chunk beantworten dort vier Regeln, darunter die allgemeine für `.js` und
 * ein Auffangnetz für die eigene Origin. Sie alle zu streichen nähme dem
 * Precache-Ersatz die Grundlage und änderte das Verhalten für alles andere mit.
 */
export const isWorkerBootstrap = (url: URL): boolean =>
  url.pathname.startsWith('/_next/static/chunks/turbopack-worker-');

/**
 * Eine vorgeladene Kachel aus dem Cache `offline-tiles` (Knopf „Für offline
 * vorbereiten", `src/lib/offlineTileDownload.ts`).
 *
 * `ignoreVary`, weil basemap.at mit `Vary: Origin` antwortet: Die Seite lädt
 * per CORS-Abruf **mit** `Origin`-Header vor, Leaflet fragt später über ein
 * `<img>` **ohne** — ohne `ignoreVary` träfe der Cache nie, und zwar ohne
 * dass irgendwo ein Fehler auftaucht.
 *
 * `caches.match` mit `cacheName` statt `caches.open(...)`: legt den Cache
 * nicht bei jeder Kachel leer an, solange nie vorbereitet wurde.
 */
export async function matchOfflineTile(
  request: Request,
  storage: CacheStorage | undefined = typeof caches === 'undefined'
    ? undefined
    : caches,
): Promise<Response | undefined> {
  if (!storage) return undefined;
  try {
    return (
      (await storage.match(request, {
        cacheName: OFFLINE_TILE_CACHE,
        ignoreVary: true,
      })) ?? undefined
    );
  } catch {
    return undefined;
  }
}

/**
 * `CacheFirst`, das zuerst den Vorrat der Offline-Vorbereitung fragt.
 *
 * Der Vorrat ist ein eigener Cache und nicht `basemap`: Dort hält
 * `oneDayCachePlugin` 64 Einträge einen Tag lang — ein paar tausend
 * vorgeladene Kacheln wären nach wenigen Minuten Kartenbenutzung wieder
 * verdrängt.
 */
export class OfflineTilesFirst extends CacheFirst {
  async _handle(request: Request, handler: StrategyHandler): Promise<Response> {
    const offline = await matchOfflineTile(request);
    if (offline) return offline;
    return super._handle(request, handler);
  }
}

/**
 * `purgeOnQuotaError` für den Kachelvorrat. Der Cache wird von der Seite
 * geschrieben und hat deshalb keinen `ExpirationPlugin`, der das selbst
 * täte: Läuft das Kontingent voll, wird er als Erstes geopfert — vor
 * App-Shell, Firestore-Cache und Warteschlangen im selben Kontingent.
 * Aufgerufen in `index.ts`.
 */
export function registerOfflineTilePurge(): void {
  registerQuotaErrorCallback(async () => {
    await caches.delete(OFFLINE_TILE_CACHE);
  });
}

/**
 * Eigene Caching-Regeln. Sie werden in `index.ts` **vor** Serwists
 * `defaultCache` eingehängt und gewinnen damit jeden Konflikt — die erste
 * passende Regel entscheidet.
 *
 * Daraus folgt die Regel für dieses Modul: **jeder Matcher wird so eng gefasst
 * wie möglich.** Trifft eine Regel mehr, als sie meint, verdrängt sie eine
 * passendere aus `defaultCache` — ohne dass irgendwo ein Fehler auftaucht. Genau
 * so kamen die beiden Google-Fonts-Stylesheets, die das Root-Layout damals
 * noch lud, nie mehr aus dem Cache: das Muster war auf `*.googleapis.com` gefasst und nahm
 * `fonts.googleapis.com` mit.
 *
 * Zwei Eigenheiten der Auswertung gehören dazu (`RegExpRoute` in serwist):
 *
 * - Bei einer **Fremd-Origin** zählt ein Regex-Treffer nur, wenn er bei Index 0
 *   beginnt. Ein zu weites Muster ist dort also von sich aus entschärft.
 * - Bei der **eigenen Origin** zählt ein Treffer an jeder Stelle der URL. `/icons\/`
 *   als Regex erfasste damit auch `/_next/static/media/icons/…`. Für eigene
 *   Pfade steht deshalb ein Funktions-Matcher mit `pathname.startsWith(…)` hier,
 *   kein Regex.
 */
export const cachePatterns: RuntimeCaching[] = [
  // Erreichbarkeitsprüfung des Verbindungsstatus (`src/lib/connectivity.ts`).
  //
  // Der Ping soll herausfinden, ob der **Server** erreichbar ist — nicht, ob
  // irgendein Cache eine Antwort hat. Serwists `defaultCache` beantwortet
  // `/api/*` mit NetworkFirst: ohne Netz käme die letzte 204 aus dem Cache, und
  // die App hielte sich im WLAN ohne Internet für online. `NetworkOnly` lässt
  // den Abruf stattdessen scheitern, und genau das ist das Signal.
  //
  // Ganz vorne, weil die erste passende Regel entscheidet; exakter Pfad, damit
  // nichts Ähnliches (`/api/pingback`) mitgenommen wird.
  {
    matcher: ({ sameOrigin, url }) =>
      sameOrigin && url.pathname === '/api/ping',
    handler: new NetworkOnly(),
  },

  // Der Firebase-Auth-Handler unter `/__/auth/*` liegt nur scheinbar bei uns:
  // `next.config.js` spiegelt ihn per Rewrite von der Firebase-Hosting-Domain
  // hierher, damit der Google-Login same-origin ablaufen kann (siehe
  // src/components/firebase/authDomain.ts).
  //
  // Für Serwist ist `/__/auth/handler` damit eine gewöhnliche Navigation der
  // eigenen Origin — und die beantwortet `defaultCache` mit NetworkFirst, also
  // mit Cache. Eine zwischengespeicherte Handler-Antwort trägt aber die
  // OAuth-Parameter genau eines Anmeldeversuchs; beim nächsten Login käme sie
  // erneut und der Ablauf bliebe stehen, ohne dass irgendwo ein Fehler
  // auftaucht.
  //
  // Diese Regel steht deshalb vorne (nur der Ping davor): Die erste passende
  // entscheidet.
  {
    matcher: ({ sameOrigin, url }) =>
      sameOrigin && url.pathname.startsWith('/__/auth/'),
    handler: new NetworkOnly(),
  },

  // MCP- und OAuth-Endpunkte dürfen nie aus dem Cache kommen — und auch nicht
  // in ihn hinein.
  //
  // `/api/mcp` trägt in jedem Aufruf ein Access Token und antwortet mit
  // Einsatzdaten; `/.well-known/*` nennt den Issuer und den öffentlichen
  // Signaturschlüssel. Ein zwischengespeichertes Discovery-Dokument überlebt
  // einen Deploy mit geänderter Adresse und bricht dann den gesamten
  // Verbindungsaufbau, ohne dass irgendwo ein Fehler auftaucht.
  //
  // Diese Regel muss **vor** allen anderen stehen: Die erste passende
  // entscheidet, und Serwists Standard für Navigationen und JSON-Antworten
  // wäre NetworkFirst — also mit Cache.
  {
    matcher: ({ sameOrigin, url }) =>
      sameOrigin &&
      (url.pathname.startsWith('/api/mcp') ||
        url.pathname.startsWith('/api/oauth/') ||
        url.pathname.startsWith('/.well-known/')),
    handler: new NetworkOnly(),
  },

  // Drive-Dateien eines Einsatzes (Sybos-Übertrag): Fotos und Videos aus dem
  // Shared Drive, über den Server und hinter der Anmeldung. Ohne diese Regel
  // fiele die Anfrage unter Serwists `apis`-Regel (NetworkFirst) und landete
  // im Cache — groß, und auf einem geteilten Gerät auch für den nächsten
  // Benutzer abrufbar.
  {
    matcher: ({ sameOrigin, url }) =>
      sameOrigin && /^\/api\/einsatz\/[^/]+\/drive\//.test(url.pathname),
    handler: new NetworkOnly(),
  },

  // Terrain-Kacheln des eigenen Höhenmodells.
  //
  // **Diese Regel muss vor der googleapis-Regel darunter stehen.** Firebase
  // Storage liegt auf `firebasestorage.googleapis.com`, fällt also unter deren
  // `NetworkOnly` — die Kacheln kämen nie in den Cache, und zwar ohne dass
  // irgendwo ein Fehler auftaucht. Genau der Cache trägt aber den
  // Hochwasserfall, in dem das Netz schlecht ist.
  //
  // Eigener `ExpirationPlugin` statt `oneDayCachePlugin`: 64 Einträge und ein
  // Tag sind für Höhenkacheln unbrauchbar. 512 Einträge fassen die
  // alte Übersichtsstufe plus einen Arbeitsvorrat an Detailblöcken.
  //
  // Funktions-Matcher und kein Regex: geprüft werden Host und Pfad getrennt.
  //
  // **Der Index gehört nicht unter `CacheFirst`** und steht deshalb als eigene
  // Regel davor. Er liegt unter demselben Prefix, trägt aber bewusst
  // `max-age=300` (siehe docs/hoehenmodell.md) — unter `CacheFirst` wäre das
  // wirkungslos und ein Gerät bekäme nach einem Nachimport für die volle
  // Haltedauer weiter die alte Verfügbarkeitsliste. Neu hinzugekommene
  // Kacheln blieben dort unsichtbar, ohne dass irgendwo ein Fehler auftaucht.
  // `StaleWhileRevalidate` liefert offline weiter aus und frischt online auf.
  {
    matcher: ({ url }) =>
      url.hostname === 'firebasestorage.googleapis.com' &&
      url.pathname.includes('/o/terrain%2F') &&
      url.pathname.endsWith('index.json'),
    handler: new StaleWhileRevalidate({
      cacheName: 'terrain-index',
      plugins: [
        new ExpirationPlugin({
          maxEntries: 4,
          maxAgeSeconds: 60 * 60 * 24 * 30,
          purgeOnQuotaError: true,
        }),
      ],
    }),
  },

  // The overview level from `overview-2/` on, in a cache of its own: it is the
  // offline package, up to 479 tiles with the neighbouring states. In the
  // shared cache below, browsing the detail level would push it out tile by
  // tile, and nobody would notice before the next operation without network.
  //
  // The old directory `overview/` stays below on purpose: it is what devices
  // hold today, and CacheFirst only looks into its own cache.
  {
    matcher: ({ url }) =>
      url.hostname === 'firebasestorage.googleapis.com' &&
      url.pathname.includes('/o/terrain%2F') &&
      url.pathname.includes('%2Foverview-') &&
      url.pathname.endsWith('.png'),
    handler: new CacheFirst({
      cacheName: 'terrain-overview',
      plugins: [
        new ExpirationPlugin({
          maxEntries: 640,
          maxAgeSeconds: 60 * 60 * 24 * 30,
          purgeOnQuotaError: true,
        }),
      ],
    }),
  },

  // Die Kacheln selbst. 30 Tage: der Kachelpfad ist versioniert, die Inhalte
  // ändern sich innerhalb einer Version nicht, und ein Monat trägt jede
  // Einsatzlage. Länger zu halten bindet nur Kontingent, das die
  // Übersichtsstufe für den Offlinefall braucht.
  {
    matcher: ({ url }) =>
      url.hostname === 'firebasestorage.googleapis.com' &&
      url.pathname.includes('/o/terrain%2F') &&
      url.pathname.endsWith('.png'),
    handler: new CacheFirst({
      cacheName: 'terrain',
      plugins: [
        new ExpirationPlugin({
          maxEntries: 512,
          maxAgeSeconds: 60 * 60 * 24 * 30,
          purgeOnQuotaError: true,
        }),
      ],
    }),
  },

  // Google-APIs nie zwischenspeichern: Serwists Rückfall für Fremd-Origins
  // (`cross-origin`, NetworkFirst) legte sonst Firestore-Antworten in den
  // Cache. Zwei Einzelheiten sind Absicht und dürfen nicht wegvereinfacht
  // werden:
  //
  // `fonts.googleapis.com` ist ausgenommen. Die App selbst lädt keine Google
  // Fonts mehr (Roboto kommt aus `@fontsource`), die Ausnahme bleibt aber:
  // Stylesheets von dort blockieren das Rendern und konnten unter
  // `NetworkOnly` bei keinem Kaltstart aus dem Cache kommen. Serwist versorgt
  // diesen Host selbst mit `StaleWhileRevalidate` — dieser Regel gehört er
  // nicht.
  //
  // Kein `networkTimeoutSeconds`. Firestores `Listen`-Kanal ist eine
  // langlebige Verbindung, die länger offen steht als jedes sinnvolle Timeout;
  // ein Abbruch nach 10 s riss sie regelmäßig auf und das SDK lief in
  // Backoff-Wiederholungen.
  {
    matcher: /^https:\/\/(?!fonts\.)[^/]+\.googleapis\.com\//i,
    handler: new NetworkOnly(),
  },

  // Die anmeldefreie Gastseite darf nie aus dem Cache kommen: ein Mitglied mit
  // installierter PWA bekäme sonst das HTML eines inzwischen widerrufenen
  // Links serviert. Ohne diesen Eintrag greift Serwists Standard (NetworkFirst
  // für Navigationen), der genau das täte.
  {
    matcher: ({ sameOrigin, url }) =>
      sameOrigin && url.pathname.startsWith('/fahrtenbuch/teilen/'),
    handler: new NetworkOnly(),
  },

  // Dasselbe für die Monitor-Seite im BlaulichtSMS-Dashboard: Ein
  // deaktivierter Link soll nicht aus dem Cache weiterlaufen
  // (docs/monitor-einbindung.md).
  {
    matcher: ({ sameOrigin, url }) =>
      sameOrigin && url.pathname.startsWith('/monitor/'),
    handler: new NetworkOnly(),
  },

  // The token of an invitation is a secret and must not stay in a cache.
  {
    matcher: ({ sameOrigin, url }) =>
      sameOrigin && url.pathname.startsWith('/einladung/'),
    handler: new NetworkOnly(),
  },

  // Funktions-Matcher auf den Pfad statt Regex: als `/icons\//` erfasste die
  // Regel jede URL der eigenen Origin, die `icons/` irgendwo enthält — etwa
  // `/_next/static/media/icons/…`, das damit im Icon-Cache statt unter den
  // Regeln für gebaute Assets landete.
  {
    matcher: ({ sameOrigin, url }) =>
      sameOrigin && url.pathname.startsWith('/icons/'),
    handler: new CacheFirst({
      cacheName: 'icons',
      plugins: [oneDayCachePlugin],
    }),
  },

  // basemap.at: vorgeladene Kacheln zuerst (siehe `OfflineTilesFirst`), sonst
  // der kurzlebige Cache der laufenden Kartenbenutzung. Derselbe Matcher wie
  // beim Vorladen (`isOfflineTileUrl`), damit beide nicht auseinanderlaufen.
  {
    matcher: ({ url }) => isOfflineTileUrl(url),
    handler: new OfflineTilesFirst({
      cacheName: 'basemap',
      plugins: [oneDayCachePlugin],
    }),
  },
  {
    matcher: /^https:\/\/tiles\.lfrz\.gv\.at\//i,
    handler: new CacheFirst({
      cacheName: 'wisa',
      plugins: [oneDayCachePlugin],
    }),
  },
  {
    // Ohne Subdomain, wie es die Nutzungsrichtlinie von OSM verlangt; die
    // alten `a.`/`b.`/`c.` bleiben drin, solange Kacheln davon im Cache liegen.
    matcher: /^https:\/\/([a-z]\.)?tile\.openstreetmap\.org\//i,
    handler: new CacheFirst({
      cacheName: 'osm',
      plugins: [oneDayCachePlugin],
    }),
  },
  {
    matcher: /^https:\/\/[a-z]\.tile\.opentopomap\.org\//i,
    handler: new CacheFirst({
      cacheName: 'opentopomap',
      plugins: [oneDayCachePlugin],
    }),
  },

  // `fonts.gstatic.com` ist ausgenommen, weil Serwist dafür eine bessere Regel
  // mitbringt: `google-fonts-webfonts` hält Schriftdateien ein Jahr, gemessen
  // ab letzter Verwendung. Diese Regel stand davor und setzte sie auf einen Tag
  // herunter — die Schriften wurden also täglich neu geladen.
  {
    matcher: /^https:\/\/(?!fonts\.)[^/]+\.gstatic\.com\//i,
    handler: new CacheFirst({
      cacheName: 'gstatic',
      plugins: [oneDayCachePlugin],
    }),
  },
  {
    matcher: /^https:\/\/unpkg\.com\//i,
    handler: new CacheFirst({
      cacheName: 'unpkg',
      plugins: [oneDayCachePlugin],
    }),
  },
];

/**
 * Eine Regel, die bei einem Fehler auf das Netz zurückfällt.
 *
 * Ohne das reicht ein Fehler in der Cache-Schicht bis in die Anwendung durch:
 * `CacheFirst` etwa wirft `SerwistError('no-response')`, sobald der
 * Cache-Zugriff scheitert, und der `fetch()` der Seite scheitert mit — obwohl
 * das Netz die Antwort hätte. Ein Service Worker darf die Anwendung nicht
 * schlechter stellen als gar keiner; im Zweifel wird also durchgereicht.
 */
function resilient(entry: RuntimeCaching): RuntimeCaching {
  const handler: RouteHandler = {
    handle: async (options) => {
      try {
        return await (typeof entry.handler === 'function'
          ? entry.handler(options)
          : entry.handler.handle(options));
      } catch (error) {
        console.warn(
          `[sw] Strategie für ${options.request.url} gescheitert, weiche aufs Netz aus`,
          error,
        );
        return fetch(options.request);
      }
    },
  };
  return { ...entry, handler };
}

/**
 * Navigationen auf eigene Seiten: Netz mit Zeitgrenze, sonst die App-Shell
 * (Kaltstart ohne Netz, siehe `appShell.ts`).
 *
 * Steht **hinter** `cachePatterns`, damit deren `NetworkOnly`-Regeln für die
 * Gastseite und den Auth-Handler weiter zuerst greifen, und **vor**
 * `defaultCache`, dessen Auffangregel `others` Navigationen sonst ohne
 * Zeitgrenze und nur einen Tag lang hielte.
 */
export function appShellRoute(
  cacheName: string,
  health: NetworkHealth = createNetworkHealth(),
): RuntimeCaching {
  return {
    matcher: ({ request, url, sameOrigin }) =>
      isAppShellNavigation({ request, url, sameOrigin }),
    handler: {
      handle: ({ request }) =>
        handleAppShellNavigation(request, {
          openCache: () => caches.open(cacheName),
          fetchFn: (r) => fetch(r),
          matchPrecache: (r) => matchInPrecache(r, caches),
          timeoutMs: health.timeoutMs(),
          onNetworkResult: health.report,
        }),
    },
  };
}

/**
 * RSC-Abrufe eigener Seiten: Netz mit Zeitgrenze, sonst ein 503, auf den
 * Next.js hart navigiert — dann antwortet `appShellRoute`. Steht vor
 * `defaultCache`, dessen RSC-Regeln (`pages-rsc`, `pages-rsc-prefetch`) ohne
 * Zeitgrenze warten und RSC-Daten früherer Builds liefern konnten.
 */
export function appShellRscRoute(
  health: NetworkHealth = createNetworkHealth(),
): RuntimeCaching {
  return {
    matcher: ({ request, url, sameOrigin }) =>
      isAppShellRscRequest({ request, url, sameOrigin }),
    handler: {
      handle: ({ request }) =>
        handleAppShellRsc(request, {
          fetchFn: (r) => fetch(r),
          timeoutMs: health.timeoutMs(),
          onNetworkResult: health.report,
        }),
    },
  };
}

/**
 * Die vollständige Regelliste des Service Workers.
 *
 * Eigene Regeln zuerst — die erste passende entscheidet. Jede Regel ist
 * gegen Fehler abgesichert, siehe `resilient`. Mit `appShellCacheName` kommt
 * die App-Shell-Regel für Navigationen dazu.
 */
export function runtimeCaching(
  defaults: RuntimeCaching[],
  options: { appShellCacheName?: string } = {},
): RuntimeCaching[] {
  // Navigation und RSC teilen sich den Netzstatus: Scheitert ein RSC-Abruf,
  // wartet die harte Navigation danach nur noch kurz.
  const health = createNetworkHealth();
  const shell = options.appShellCacheName
    ? [appShellRoute(options.appShellCacheName, health), appShellRscRoute(health)]
    : [];
  return [...cachePatterns, ...shell, ...defaults].map(resilient);
}
