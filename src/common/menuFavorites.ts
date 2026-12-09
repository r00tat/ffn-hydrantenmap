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

/**
 * Tauscht `id` mit dem `delta`-ten Nachbarn (negativ: nach oben). Mit `shown`
 * zählen nur die angezeigten Einträge: Gespeicherte, aber ausgeblendete
 * Favoriten (fehlendes Recht, entfernter Menüpunkt) werden übersprungen,
 * sonst bewegte ein Klick auf der Profilseite sichtbar nichts. Ohne Nachbarn
 * bleibt die Liste unverändert.
 */
export function moveFavorite(
  list: string[],
  id: string,
  delta: number,
  shown?: ReadonlySet<string>,
): string[] {
  const from = list.indexOf(id);
  if (from < 0 || delta === 0) return list;
  const step = Math.sign(delta);
  let remaining = Math.abs(delta);
  let to = from;
  while (remaining > 0) {
    to += step;
    if (to < 0 || to >= list.length) return list;
    if (!shown || shown.has(list[to])) remaining--;
  }
  const next = [...list];
  next[from] = list[to];
  next[to] = id;
  return next;
}

/**
 * Verschiebt `activeId` an die Stelle von `overId` (Ziehen und Ablegen).
 * Unbekannte IDs oder dasselbe Ziel lassen die Liste unverändert.
 */
export function moveVisible(
  list: string[],
  activeId: string,
  overId: string,
): string[] {
  const from = list.indexOf(activeId);
  const to = list.indexOf(overId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  next.splice(from, 1);
  next.splice(to, 0, activeId);
  return next;
}

/**
 * Überträgt eine neue Reihenfolge der angezeigten Favoriten auf die
 * gespeicherte Liste. Ausgeblendete Einträge (fehlendes Recht, entfernter
 * Menüpunkt) behalten ihren Platz; die Plätze der angezeigten werden der
 * Reihe nach mit `visibleOrder` belegt.
 */
export function applyVisibleOrder(
  list: string[],
  visibleOrder: string[],
): string[] {
  const shown = new Set(visibleOrder);
  let next = 0;
  const result = list.map((id) => (shown.has(id) ? visibleOrder[next++] : id));
  return result.every((id, i) => id === list[i]) ? list : result;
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
