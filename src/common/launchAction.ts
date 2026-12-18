/**
 * Aktionen, mit denen ein App-Shortcut, ein Widget oder ein PWA-Shortcut die
 * App startet — etwa `/map?start=assistant`.
 *
 * Der Parameter lebt nur bis zum ersten Mount: `LaunchActions` liest ihn,
 * entfernt ihn per `history.replaceState` und gibt den Auftrag über einen
 * `PendingRequest` weiter. Bliebe er in der Adresse, startete jedes Neuladen
 * den Assistenten erneut, und die Einsatzseiten könnten nicht mehr ohne
 * Router wechseln (`canNavigateInPlace`, siehe docs/tastenkuerzel.md).
 */
export const LAUNCH_PARAM = 'start';

export const LAUNCH_ACTIONS = ['assistant', 'diary'] as const;
export type LaunchAction = (typeof LAUNCH_ACTIONS)[number];

function isLaunchAction(value: string | null): value is LaunchAction {
  return (LAUNCH_ACTIONS as readonly string[]).includes(value ?? '');
}

/** Liest die Startaktion aus `location.search`; Unbekanntes zählt nicht. */
export function parseLaunchAction(search: string): LaunchAction | undefined {
  const value = new URLSearchParams(search).get(LAUNCH_PARAM);
  return isLaunchAction(value) ? value : undefined;
}

/** Pfad samt Query und Hash, ohne den Startparameter. */
export function stripLaunchAction(pathWithQuery: string): string {
  const url = new URL(pathWithQuery, 'http://localhost');
  if (!url.searchParams.has(LAUNCH_PARAM)) return pathWithQuery;
  url.searchParams.delete(LAUNCH_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}
