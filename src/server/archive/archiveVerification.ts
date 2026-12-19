/**
 * Prüfungen der Archivierung — rein, ohne Firestore und Drive, damit sie für
 * sich getestet werden können. Jede liefert eine Liste von Befunden; leer
 * heißt geprüft und in Ordnung. Gelöscht wird nur bei leerer Liste.
 */
import { createHash } from 'node:crypto';
import { BACKUP_VERSION, type FirecallExport } from '../../common/firecallBackup';
import { ARCHIVE_COUNT_KEYS, type ArchiveCounts } from '../../common/firecallArchive';
import { countBackup } from './firecallBackup';

export function md5Hex(data: Uint8Array | string): string {
  return createHash('md5').update(data).digest('hex');
}

/** Unterschiede je Teil zwischen zwei Zählungen. */
export function compareCounts(
  label: string,
  expected: Partial<ArchiveCounts>,
  actual: Partial<ArchiveCounts>,
): string[] {
  return ARCHIVE_COUNT_KEYS.flatMap((key) => {
    if (expected[key] === undefined || actual[key] === undefined) return [];
    return expected[key] === actual[key]
      ? []
      : [`${label}: ${key} ${actual[key]} statt ${expected[key]}`];
  });
}

/**
 * Prüft eine Sicherung, wie sie aus dem Drive zurückgelesen wurde.
 *
 * - die Bytes sind dieselben, die hochgeladen wurden (MD5 laut Drive und
 *   nachgerechnet),
 * - die Datei ist gültiges JSON im aktuellen Format, für diesen Einsatz und
 *   ohne weggelassene Teile,
 * - sie enthält je Teil genau so viele Dokumente, wie Firestore zählt,
 * - jeder Anhang ist eingebettet, bis auf die im Storage schon fehlenden.
 */
export function verifyBackupFile(params: {
  firecallId: string;
  uploaded: { md5: string; size: number };
  driveMd5?: string | null;
  driveSize?: number | null;
  downloaded: Uint8Array;
  firestoreCounts: Omit<ArchiveCounts, 'attachments'>;
  expectedAttachments: number;
}): { problems: string[]; backup?: FirecallExport } {
  const problems: string[] = [];
  const { uploaded, downloaded } = params;

  if (params.driveMd5 !== uploaded.md5) {
    problems.push(`Sicherung: MD5 laut Drive ${params.driveMd5} statt ${uploaded.md5}`);
  }
  if (
    params.driveSize !== undefined &&
    params.driveSize !== null &&
    Number(params.driveSize) !== uploaded.size
  ) {
    problems.push(`Sicherung: Größe laut Drive ${params.driveSize} statt ${uploaded.size}`);
  }
  const downloadedMd5 = md5Hex(downloaded);
  if (downloadedMd5 !== uploaded.md5) {
    problems.push(`Sicherung: zurückgelesene Datei hat MD5 ${downloadedMd5} statt ${uploaded.md5}`);
  }

  let backup: FirecallExport;
  try {
    backup = JSON.parse(Buffer.from(downloaded).toString('utf8')) as FirecallExport;
  } catch (err) {
    return { problems: [...problems, `Sicherung: kein gültiges JSON (${err})`] };
  }

  if (backup.id !== params.firecallId) {
    problems.push(`Sicherung: gehört zu Einsatz ${backup.id}, erwartet ${params.firecallId}`);
  }
  if (backup.backupVersion !== BACKUP_VERSION) {
    problems.push(`Sicherung: Format ${backup.backupVersion} statt ${BACKUP_VERSION}`);
  }
  if (backup.omitted?.length) {
    problems.push(`Sicherung: unvollständig, weggelassen: ${backup.omitted.join(', ')}`);
  }
  if (!Array.isArray(backup.items)) {
    problems.push('Sicherung: keine Elemente');
    return { problems };
  }

  const counts = countBackup(backup);
  problems.push(...compareCounts('Sicherung gegen Firestore', params.firestoreCounts, counts));
  if (counts.attachments !== params.expectedAttachments) {
    problems.push(
      `Sicherung: ${counts.attachments} eingebettete Anhänge statt ${params.expectedAttachments}`,
    );
  }
  return { problems, backup };
}

/** Eine hochgeladene Datei gegen das, was Drive über sie meldet. */
export function verifyUploadedFile(
  name: string,
  local: { md5: string; size: number },
  drive: { md5Checksum?: string | null; size?: string | number | null },
): string[] {
  const problems: string[] = [];
  if (drive.md5Checksum !== local.md5) {
    problems.push(`${name}: MD5 laut Drive ${drive.md5Checksum} statt ${local.md5}`);
  }
  if (drive.size !== undefined && drive.size !== null && Number(drive.size) !== local.size) {
    problems.push(`${name}: Größe laut Drive ${drive.size} statt ${local.size}`);
  }
  return problems;
}

/**
 * Text für den Vergleich mit dem PDF: ohne Leerraum und in Kleinbuchstaben.
 * Umbrüche, die das Layout in einen Text setzt, sollen den Vergleich nicht
 * scheitern lassen — fehlende Wörter dagegen schon. Bindestriche fallen
 * ebenfalls weg: react-pdf trennt lange Wörter am Zeilenende und setzt dort
 * einen Trennstrich, den der Ausgangstext nicht hat. Die Silbentrennung global
 * abzuschalten (`Font.registerHyphenationCallback`) träfe auch die übrigen
 * PDFs des Dienstes.
 */
export function normalizeForPdfMatch(text: string): string {
  return text.replace(/[\s\-­]+/g, '').toLowerCase();
}

/**
 * Prüft, ob jede Pflichtangabe des Berichts im Text des PDFs vorkommt. Die
 * Angaben kommen aus dem Berichtsmodell (`archiveReportModel.ts`): je
 * Datensatz ein kennzeichnender Text (Titel, Nummer, Nachricht).
 */
export function verifyPdfText(
  pageTexts: string[],
  required: { section: string; text: string }[],
): string[] {
  const haystack = normalizeForPdfMatch(pageTexts.join(' '));
  return required
    .filter((r) => {
      const needle = normalizeForPdfMatch(r.text);
      return needle.length > 0 && !haystack.includes(needle);
    })
    .map((r) => `PDF: „${r.text}" (${r.section}) fehlt`);
}
