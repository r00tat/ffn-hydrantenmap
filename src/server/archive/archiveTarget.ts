export interface ArchiveTarget {
  folderId: string;
  /** Create a year folder below `folderId` (default folders only). */
  yearFolder: boolean;
  /** The folder came from the user and must be checked before use. */
  needsCheck: boolean;
}

/**
 * Pick the Drive folder a firecall is archived to.
 *
 * A folder the user chose explicitly takes the firecall folder directly. Without
 * one, the default folder of the firecall's group applies. If the group has none,
 * the folder shown in the dialog (`fallback`, the default folder of another group
 * in a bulk run) applies the same way, i.e. with a year folder.
 */
export function resolveArchiveTarget({
  chosen,
  groupDefault,
  fallback,
}: {
  chosen?: string;
  groupDefault?: string;
  fallback?: string;
}): ArchiveTarget | undefined {
  if (chosen) return { folderId: chosen, yearFolder: false, needsCheck: true };
  if (groupDefault) return { folderId: groupDefault, yearFolder: true, needsCheck: false };
  if (fallback) return { folderId: fallback, yearFolder: true, needsCheck: true };
  return undefined;
}
