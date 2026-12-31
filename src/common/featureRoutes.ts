import { FIRECALL_SECTION_NAMES, type FirecallSectionName } from './appShellRoutes';
import {
  FEATURE_SCOPES,
  isFeatureEnabled,
  isFeatureEnabledInAny,
  isToolEnabled,
  MANGEL_FEATURES,
  type FeatureGroup,
  type FeatureId,
} from './features';

/**
 * Which module a page belongs to. Every page is either listed here or in
 * `ALWAYS_ON_ROUTES`; `featureRoutes.test.ts` checks this against the file
 * system, so a new page needs a decision.
 */

/** An entry covers everything below it; the longest match wins. */
export const FEATURE_ROUTES: Readonly<Record<string, readonly FeatureId[]>> = {
  '/fahrtenbuch': ['fahrtenbuch'],
  '/fahrtenbuch/maengel': MANGEL_FEATURES,
  '/atemschutz': ['atemschutz'],
  '/atemschutzueberwachung': ['atemschutz'],
  '/admin/atemschutz': ['atemschutz'],
  '/geraete': ['geraete'],
  '/einsatz-geraete': ['geraete'],
  '/bekleidung': ['bekleidung'],
  '/einteilung': ['einteilung'],
  '/ausrueckeordnung': ['einteilung'],
  '/kennzeichen': ['kennzeichen'],
  '/risikoobjekte': ['risikoobjekte'],
  '/kostenersatz': ['kostenersatz'],
  '/geschaeftsbuch': ['geschaeftsbuch'],
  '/chat': ['chat'],
  '/sybos': ['sybos'],
  '/loeschwasserversorgung': ['loeschwasser'],
  '/hochwasser': ['hochwasser'],
  '/dammbau': ['hochwasser'],
  '/schadstoff': ['schadstoff'],
  '/rettungskarten': ['rettungskarten'],
  '/ai': ['ki'],
};

/** Pages no group can switch off, with the reason where it is not obvious. */
export const ALWAYS_ON_ROUTES: Readonly<Record<string, string>> = {
  '/': 'Map',
  '/map': 'Map',
  '/about': 'App',
  '/admin': 'Administration; vehicles and tariffs are master data of several modules',
  '/auditlog': 'Administration',
  '/blaulicht-sms': 'Alarms are the source of firecalls',
  '/datenschutz': 'App',
  '/details': 'Firecall core',
  '/docs': 'Documentation',
  '/ebenen': 'Firecall core',
  '/einsaetze': 'Firecall core',
  '/einsatzmittel': 'Firecall core',
  '/einsatzorte': 'Firecall core',
  '/einladung': 'Account; joining a group',
  '/fahrzeuge': 'Firecall core',
  '/tagebuch': 'Firecall core',
  '/print': 'Firecall core',
  '/fahrtenbuch/teilen': 'Guest page without a session; the server checks the link',
  '/groups': 'Group administration',
  '/login': 'Account',
  '/meine-meldungen': 'Account',
  '/monitor': 'Guest page without a session',
  '/oauth': 'Account',
  '/offline': 'App',
  '/personal': 'Personnel is used by several modules',
  '/profile': 'Account',
  '/tastenkuerzel': 'Account',
  '/tokens': 'Account',
  '/undefined': 'Fallback page',
  '/users': 'Administration',
  '/verbundene-anwendungen': 'Account',
  '/wetter': 'Map',
};

const FIRECALL_SECTION_FEATURES: Readonly<Record<FirecallSectionName, readonly FeatureId[]>> = {
  ebenen: [],
  tagebuch: [],
  einsatzmittel: [],
  einsatzorte: [],
  print: [],
  details: [],
  einsaetze: [],
  geschaeftsbuch: ['geschaeftsbuch'],
  chat: ['chat'],
  sybos: ['sybos'],
  einteilung: ['einteilung'],
  fahrtenbuch: ['fahrtenbuch'],
  loeschwasserversorgung: ['loeschwasser'],
  dammbau: ['hochwasser'],
  hochwasser: ['hochwasser'],
  atemschutz: ['atemschutz'],
  atemschutzueberwachung: ['atemschutz'],
  geraete: ['geraete'],
};

/** Pages below a firecall with a route of their own. */
const FIRECALL_ROUTE_FEATURES: Readonly<Record<string, readonly FeatureId[]>> = {
  kostenersatz: ['kostenersatz'],
  schadstoff: ['schadstoff'],
};

export interface RouteFeature {
  /** Any of these is enough; empty means always on. */
  features: readonly FeatureId[];
  /** Page of a firecall: its group decides. */
  inFirecall: boolean;
  /** Group named in the path, e.g. `/fahrtenbuch/<groupId>/<vehicleId>`. */
  groupId?: string;
}

/** The longest listed route that covers the path, or `undefined`. */
export function matchRoute(pathname: string, routes: readonly string[]): string | undefined {
  return routes
    .filter((r) => pathname === r || (r !== '/' && pathname.startsWith(`${r}/`)))
    .sort((a, b) => b.length - a.length)[0];
}

const FAHRTENBUCH_PAGES = ['maengel', 'statistik', 'teilen'];

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function routeFeature(pathname: string): RouteFeature {
  const segments = pathname.split('/').filter(Boolean);
  if (segments[0] === 'einsatz') {
    const section = segments[2] ?? '';
    const isSection = (FIRECALL_SECTION_NAMES as readonly string[]).includes(section);
    return {
      features: isSection
        ? FIRECALL_SECTION_FEATURES[section as FirecallSectionName]
        : Object.hasOwn(FIRECALL_ROUTE_FEATURES, section)
          ? FIRECALL_ROUTE_FEATURES[section]
          : [],
      inFirecall: true,
    };
  }
  const route = matchRoute(pathname, [
    ...Object.keys(FEATURE_ROUTES),
    ...Object.keys(ALWAYS_ON_ROUTES),
  ]);
  let groupSegment: string | undefined;
  if (segments[0] === 'fahrtenbuch' && !FAHRTENBUCH_PAGES.includes(segments[1])) {
    groupSegment = segments[1];
  } else if (segments[0] === 'atemschutz' && segments[1] === 'pruefungen') {
    groupSegment = segments[2];
  }
  const groupId = groupSegment ? safeDecode(groupSegment) : undefined;
  return {
    features: (route && FEATURE_ROUTES[route]) || [],
    inFirecall: false,
    ...(groupId && { groupId }),
  };
}

export interface RouteFeatureContext {
  /** The firecall's group; `undefined` while unknown, which counts as on. */
  firecallGroup: FeatureGroup | undefined;
  /** The user's own groups. */
  groups: readonly FeatureGroup[];
}

/** Is the page available? Shared by menu, launcher widget and page gate. */
export function isRouteEnabled(
  { features, inFirecall, groupId }: RouteFeature,
  { firecallGroup, groups }: RouteFeatureContext,
): boolean {
  if (features.length === 0) return true;
  if (groupId) {
    return isFeatureEnabled(
      groups.find((g) => g.id === groupId),
      features,
    );
  }
  const scope = FEATURE_SCOPES[features[0]];
  if (inFirecall || scope === 'firecall') return isFeatureEnabled(firecallGroup, features);
  return scope === 'tool'
    ? isToolEnabled(groups, features)
    : isFeatureEnabledInAny(groups, features);
}
