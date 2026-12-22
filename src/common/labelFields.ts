import type { DataSchemaField } from '../components/firebase/firestore';

/** Selects the item's name; `$` cannot occur in the key of a data field. */
export const LABEL_NAME_KEY = '$name';

/**
 * Fields a layer shows in its map labels. Without a selection, or when none of
 * the selected fields exists any more, this is the name.
 */
export function resolveLabelFields(
  labelFields: readonly string[] | undefined,
  dataSchema: readonly DataSchemaField[] | undefined,
): string[] {
  const known = new Set([LABEL_NAME_KEY, ...(dataSchema ?? []).map((f) => f.key)]);
  const selected = (labelFields ?? []).filter((key) => known.has(key));
  return selected.length > 0 ? selected : [LABEL_NAME_KEY];
}
