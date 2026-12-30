import { Diary, FirecallItem, Fzg } from '../firebase/firestore';

/** So that the list stays short enough to pick from. */
const MAX_RECENT = 8;

/**
 * Suggestions for "from" and "to" of a diary entry: the fixed roles, whoever
 * was named last, then units and vehicles of the firecall. Vehicles of other
 * brigades carry the brigade, several brigades have an "RLF".
 */
export function collectDiaryContacts(
  items: FirecallItem[],
  roles: string[],
  ownFw?: string,
): string[] {
  const recent = items
    .filter((item): item is Diary => item.type === 'diary')
    .sort((a, b) => (b.datum ?? '').localeCompare(a.datum ?? ''))
    .flatMap((entry) => [entry.an, entry.von]);
  const byName = (a: string, b: string) => a.localeCompare(b, 'de', { numeric: true });
  const units = items
    .filter((item) => item.type === 'tacticalUnit')
    .map((item) => item.name)
    .sort(byName);
  const vehicles = items
    .filter((item): item is Fzg => item.type === 'vehicle')
    .map((item) => (item.fw && item.fw !== ownFw ? `${item.name} ${item.fw}` : item.name))
    .sort(byName);

  return unique([
    ...roles,
    ...unique(recent).slice(0, MAX_RECENT),
    ...units,
    ...vehicles,
  ]);
}

function unique(names: (string | undefined)[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of names) {
    const name = raw?.trim();
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  return [...seen.values()];
}
