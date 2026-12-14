/**
 * Mit welchem Konto die Monitor-Seite liest.
 *
 * - `monitor`: der Monitor-Benutzer des Links ist angemeldet.
 * - `signIn`: niemand oder nur ein Gast/anderer Monitor ist angemeldet — die
 *   Seite meldet sich mit dem Token des Links an.
 * - `preview`: ein Mitglied der Gruppe oder ein Admin öffnet den Link, etwa
 *   aus der Verwaltung. Die Seite liest mit dessen Konto; sie meldet es nicht
 *   ab, sonst wäre nach der Vorschau die eigene Anmeldung weg.
 * - `foreign`: ein Mitglied einer anderen Gruppe ist angemeldet. Auch das
 *   bleibt angemeldet; die Seite bittet um ein privates Fenster.
 */
export type MonitorAuthMode =
  | 'loading'
  | 'signIn'
  | 'monitor'
  | 'preview'
  | 'foreign';

export interface MonitorLoginState {
  isAuthLoading: boolean;
  uid?: string;
  isAdmin: boolean;
  groups?: string[];
}

export function monitorAuthMode(
  login: MonitorLoginState,
  groupId: string,
  monitorUid: string,
): MonitorAuthMode {
  if (login.isAuthLoading) return 'loading';
  if (!login.uid) return 'signIn';
  if (login.uid === monitorUid) return 'monitor';
  const groups = (login.groups ?? []).filter((g) => g !== 'allUsers');
  if (login.isAdmin || groups.includes(groupId)) return 'preview';
  if (groups.length > 0) return 'foreign';
  return 'signIn';
}
