import 'server-only';

import { buildArchiveReport, type ArchiveReport } from './archiveReportModel';
import { mapPoints } from './archiveFirecall';
import { collectFirecallBackup, type BackupSource } from './firecallBackup';
import type { MapPoint } from './staticMap';

export interface FirecallReportDeps {
  source: BackupSource;
  renderMap(points: MapPoint[]): Promise<Buffer | undefined>;
  renderPdf(
    report: ArchiveReport,
    options: { mapImage?: Buffer; footer: string },
  ): Promise<Uint8Array>;
  /** E-Mail des Benutzers, der den Bericht anfordert. */
  user: string;
  groupName?: string;
  photoFolderUrl?: string;
  /**
   * Kostenersatz mit in den Bericht nehmen. Nur mit `kostenersatz.use` in der
   * Gruppe des Einsatzes: Die Berechnungen enthalten Anschrift und
   * Kontaktdaten der Zahlungspflichtigen.
   */
  includeKostenersatz: boolean;
  now?: () => Date;
}

/**
 * Der Einsatzbericht als PDF für den Download von der Druckseite — derselbe
 * Bericht wie im Archiv (`buildArchiveReport`, `renderArchivePdf`), damit es
 * nur einen PDF-Export gibt. Unterschiede: Anhänge werden nicht geladen (der
 * Bericht nennt nur ihre Namen), Kostenersatz nur mit Recht, und es gibt keine
 * Prüfung gegen Firestore — die gehört zum Archivieren vor dem Löschen.
 */
export async function renderFirecallReportPdf(
  firecallId: string,
  deps: FirecallReportDeps,
): Promise<{ pdf: Uint8Array; name: string }> {
  const generatedAt = (deps.now ?? (() => new Date()))().toISOString();
  const { backup } = await collectFirecallBackup(firecallId, deps.source, {
    attachmentData: false,
  });
  if (!deps.includeKostenersatz) backup.kostenersatz = [];

  const report = buildArchiveReport(backup, {
    generatedAt,
    generatedBy: deps.user,
    groupName: deps.groupName,
    photoFolderUrl: deps.photoFolderUrl,
    purpose: 'export',
  });
  let mapImage: Buffer | undefined;
  try {
    mapImage = await deps.renderMap(mapPoints(backup, backup.items));
  } catch (err) {
    console.warn(`report map for ${firecallId} failed`, err);
  }
  const pdf = await deps.renderPdf(report, {
    mapImage,
    footer: `${backup.name} · erstellt ${generatedAt.slice(0, 10)} · ${firecallId}`,
  });
  return { pdf, name: backup.name || firecallId };
}
