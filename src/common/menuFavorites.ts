/**
 * Menü-Favoriten eines Benutzers: eine geordnete Liste von Menüpunkt-IDs,
 * gespeichert als `menuFavorites` in `userSettings/{uid}`. Die Reihenfolge
 * der Liste ist die Anzeigereihenfolge im Menü.
 */

/** Liest den gespeicherten Wert tolerant: nur Strings, ohne Duplikate. */
export function normalizeFavorites(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry === 'string' && entry) seen.add(entry);
  }
  return [...seen];
}

/** Entfernt `id`, wenn vorhanden; sonst kommt `id` ans Ende. */
export function toggleFavorite(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((f) => f !== id) : [...list, id];
}

/** Verschiebt `id` um `delta` Positionen; an den Rändern bleibt alles gleich. */
export function moveFavorite(
  list: string[],
  id: string,
  delta: number,
): string[] {
  const from = list.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/**
 * Die Menüpunkte zu den Favoriten, in deren Reihenfolge. Unbekannte IDs (etwa
 * ein entfernter Menüpunkt) und Punkte, die der Benutzer gerade nicht sehen
 * darf, fallen heraus — gespeichert bleiben sie trotzdem.
 */
export function resolveFavorites<T>(
  list: string[],
  itemsById: ReadonlyMap<string, T>,
  isVisible: (item: T) => boolean,
): T[] {
  const result: T[] = [];
  for (const id of list) {
    const item = itemsById.get(id);
    if (item && isVisible(item)) result.push(item);
  }
  return result;
}
