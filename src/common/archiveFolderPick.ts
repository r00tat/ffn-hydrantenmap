/** Ein Ordner neben dem gesuchten, mit der Einsatz-Kennung aus `appProperties`. */
export interface ArchiveFolderCandidate {
  id: string;
  name: string;
  firecallId?: string;
}

/**
 * Archivordner eines Einsatzes unter seinen Geschwistern finden oder einen
 * freien Namen wählen. Der Name allein („Datum_Name") ist nicht eindeutig: Zwei
 * Einsätze gleichen Namens am selben Tag landeten sonst im selben Ordner, und
 * der zweite überschriebe Bericht und Sicherung des ersten.
 *
 * Gehört ein Ordner schon diesem Einsatz (Kennung `firecallId`), wird er
 * genommen, egal wie er heißt. Sonst gilt jeder Ordner mit dem Namen als belegt
 * — auch einer ohne Kennung, von dem niemand weiß, wessen Dateien darin liegen —
 * und der Einsatz bekommt „Name (2)", „Name (3)" …
 */
export function pickArchiveFolder(
  siblings: ArchiveFolderCandidate[],
  name: string,
  firecallId: string,
): { id: string } | { name: string } {
  const own = siblings.find((f) => f.firecallId === firecallId);
  if (own) return { id: own.id };
  const taken = new Set(siblings.map((f) => f.name));
  let candidate = name;
  for (let n = 2; taken.has(candidate); n += 1) candidate = `${name} (${n})`;
  return { name: candidate };
}
