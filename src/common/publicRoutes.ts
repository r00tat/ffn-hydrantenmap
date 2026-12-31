import { INVITATION_PATH_PREFIX } from './groupInvitation';

/**
 * Routen, die ohne Anmeldung gerendert werden. `AuthorizationApp` in
 * `AppProviders` ersetzt `children` sonst durch die Login-Oberfläche, egal was
 * die Route selbst tut.
 *
 * Der abschließende Schrägstrich ist Absicht: nur die Unterseiten mit Token
 * sind öffentlich, nicht ein Präfix wie `/fahrtenbuch`.
 */
export const PUBLIC_ROUTE_PREFIXES: string[] = [
  '/fahrtenbuch/teilen/',
  // Monitor im BlaulichtSMS-Dashboard, docs/monitor-einbindung.md
  '/monitor/',
];

export function isPublicRoute(pathname?: string | null): boolean {
  if (!pathname) return false;
  return PUBLIC_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function isInvitationPage(pathname?: string | null): boolean {
  return pathname?.startsWith(INVITATION_PATH_PREFIX) ?? false;
}

/**
 * Pages that signed-out visitors may read instead of the login. Unlike the
 * public routes above, signed-in users see them inside the normal app. Apple
 * opens the privacy policy without an account; an invitation into a group shows
 * its own login, so registering ends on the question whether to join.
 */
export function isReadableSignedOut(pathname?: string | null): boolean {
  return pathname === '/datenschutz' || isInvitationPage(pathname);
}
