/**
 * Archivieren und Löschen eines Einsatzes — der Ablauf ohne I/O-Details.
 *
 * Archivieren (nur bei „nur lesen", damit sich während des Exports nichts
 * ändert):
 *  1. Sicherung sammeln (alle Untersammlungen, Anhänge eingebettet).
 *  2. Unabhängig per Aggregation zählen und gegen die Sicherung halten.
 *  3. Bericht bauen, als PDF rendern, Text zurücklesen und jede Angabe suchen.
 *  4. Ins Drive laden: Bericht, Sicherung, Anhänge, Kostenersatz-Belege — je Datei MD5
 *     und Größe laut Drive gegen die lokalen Werte.
 *  5. Sicherung aus dem Drive zurücklesen und vollständig prüfen.
 *  6. Erst dann den Archivvermerk schreiben.
 *
 * Löschen (nur nach erfolgreicher Archivierung): Die Sicherung wird *noch
 * einmal* aus dem Drive gelesen und gegen den jetzigen Stand in Firestore
 * gezählt — zwischen Archivieren und Löschen kann Zeit vergangen sein, eine
 * Datei kann im Drive verschwunden oder ersetzt worden sein. Nur wenn das
 * ohne Befund bleibt, wird gelöscht.
 *
 * Hintergrund: docs/einsatz-archiv.md.
 */
import 'server-only';

import { firecallFolderNaming } from '../../common/driveFolderName';
import {
  ARCHIVE_ATTACHMENTS_FOLDER,
  ARCHIVE_BACKUP_FILE,
  ARCHIVE_KOSTENERSATZ_FOLDER,
  ARCHIVE_PDF_FILE,
  type ArchiveFileInfo,
  type FirecallArchiveInfo,
  type FirecallArchiveRecord,
} from '../../common/firecallArchive';
import type { Firecall, FirecallItem } from '../../components/firebase/firestore';
import { buildArchiveReport, type ArchiveReport } from './archiveReportModel';
import { compareCounts, md5Hex, verifyBackupFile, verifyUploadedFile } from './archiveVerification';
import {
  ArchiveError,
  collectFirecallBackup,
  countFirecallInFirestore,
  type BackupSource,
} from './firecallBackup';
import type { MapPoint } from './staticMap';

export interface ArchiveDriveOps {
  /** `<Archivordner>/<Jahr>/<Datum_Name>` anlegen bzw. finden. */
  ensureFolder(parentId: string, name: string): Promise<string>;
  /**
   * Ordner des Einsatzes unter `parentId`: gefunden über die Einsatz-ID, nicht
   * über den Namen, damit zwei gleichnamige Einsätze nicht im selben Ordner landen.
   */
  ensureFirecallFolder(
    parentId: string,
    name: string,
    firecallId: string,
    previousId?: string,
  ): Promise<string>;
  upload(
    folderId: string,
    name: string,
    data: Uint8Array,
    mimeType: string,
  ): Promise<{ id: string; md5Checksum?: string | null; size?: string | null }>;
  info(
    fileId: string,
  ): Promise<{ md5Checksum?: string | null; size?: string | null; trashed?: boolean | null }>;
  download(fileId: string): Promise<Uint8Array>;
  shortcut(folderId: string, name: string, targetId: string): Promise<void>;
  folderUrl(folderId: string): string;
  fileUrl(fileId: string): string;
}

export interface ArchiveDeps {
  source: BackupSource;
  drive: ArchiveDriveOps;
  archiveFolderId: string;
  /**
   * Jahresordner zwischen Archivordner und Einsatz-Ordner anlegen. Gilt für
   * den Standardordner der Gruppe; wer beim Archivieren selbst einen Ordner
   * wählt, will den Einsatz genau dort haben. Vorgabe: ja.
   */
  yearFolder?: boolean;
  renderMap(points: MapPoint[]): Promise<Buffer | undefined>;
  renderPdf(
    report: ArchiveReport,
    options: { mapImage?: Buffer; footer: string },
  ): Promise<Uint8Array>;
  verifyPdf(pdf: Uint8Array, report: ArchiveReport): Promise<string[]>;
  /**
   * Beleg einer Kostenersatz-Berechnung als eigenes PDF. Scheitert er (etwa
   * weil Absender oder Bankverbindung der Gruppe fehlen), bleibt es bei einer
   * Warnung: Die Berechnung steht vollständig in Sicherung und Bericht.
   */
  renderKostenersatz?(calculationId: string): Promise<{ name: string; data: Uint8Array }>;
  saveResult(info: FirecallArchiveInfo, record: FirecallArchiveRecord): Promise<void>;
  user: string;
  groupName?: string;
  now?: () => Date;
}

const COLORS: Record<string, string> = {
  vehicle: '#1565c0',
  tacticalUnit: '#1565c0',
  marker: '#d32f2f',
  hydrant: '#00838f',
};

export function mapPoints(firecall: Firecall, items: FirecallItem[]): MapPoint[] {
  const points: MapPoint[] = items
    .filter((i) => i.deleted !== true && typeof i.lat === 'number' && typeof i.lng === 'number')
    .filter((i) => !['diary', 'gb', 'layer'].includes(i.type))
    .map((i) => ({
      lat: i.lat as number,
      lng: i.lng as number,
      color: COLORS[i.type] ?? '#ef6c00',
    }));
  if (points.length === 0 && typeof firecall.lat === 'number' && typeof firecall.lng === 'number') {
    points.push({ lat: firecall.lat, lng: firecall.lng });
  }
  return points;
}

function failIf(problems: string[], what: string) {
  if (problems.length > 0) {
    throw new ArchiveError('verificationFailed', `${what}:\n${problems.join('\n')}`);
  }
}

export async function archiveFirecall(
  firecallId: string,
  deps: ArchiveDeps,
): Promise<FirecallArchiveInfo> {
  const now = (deps.now ?? (() => new Date()))();
  const generatedAt = now.toISOString();
  const warnings: string[] = [];

  // 1. Sammeln
  const { backup, counts, attachmentFiles, attachmentFileNames, missingAttachments } =
    await collectFirecallBackup(firecallId, deps.source);
  if (backup.readOnly !== true) {
    throw new ArchiveError('notReadOnly', `firecall ${firecallId} is not read-only`);
  }
  for (const url of missingAttachments) {
    warnings.push(`Anhang fehlt im Storage und konnte nicht gesichert werden: ${url}`);
  }

  // 2. Unabhängig zählen
  const drawingIds = backup.items
    .filter((i) => i.type === 'drawing' && i.id)
    .map((i) => i.id as string);
  const historyIds = (backup.history ?? []).map((h) => h.id).filter((id): id is string => !!id);
  const firestoreCounts = await countFirecallInFirestore(deps.source, drawingIds, historyIds);
  failIf(
    compareCounts('Sicherung gegen Firestore', firestoreCounts, counts),
    'Sicherung unvollständig',
  );

  // 3. Ordner anlegen und Anhänge hochladen — vor dem Bericht, damit er die
  // Dateien im Drive verlinken kann.
  const { year, folderName } = firecallFolderNaming(backup, now);
  const parentFolder =
    deps.yearFolder === false
      ? deps.archiveFolderId
      : await deps.drive.ensureFolder(deps.archiveFolderId, year);
  const folderId = await deps.drive.ensureFirecallFolder(
    parentFolder,
    folderName,
    firecallId,
    backup.archive?.folderId,
  );
  const files: ArchiveFileInfo[] = [];
  const upload = async (parent: string, name: string, data: Uint8Array, mime: string) => {
    const local = { md5: md5Hex(data), size: data.length };
    const uploaded = await deps.drive.upload(parent, name, data, mime);
    failIf(verifyUploadedFile(name, local, uploaded), 'Upload fehlerhaft');
    files.push({ name, driveFileId: uploaded.id, size: local.size, md5: local.md5 });
    return { uploaded, local };
  };

  const attachmentIds = new Map<string, string>();
  if (attachmentFiles.length > 0) {
    const attachmentsFolder = await deps.drive.ensureFolder(folderId, ARCHIVE_ATTACHMENTS_FOLDER);
    for (const file of attachmentFiles) {
      const { uploaded } = await upload(
        attachmentsFolder,
        file.name,
        file.data,
        file.contentType ?? 'application/octet-stream',
      );
      attachmentIds.set(file.name, uploaded.id);
    }
  }

  // 4. Bericht
  const report = buildArchiveReport(backup, {
    generatedAt,
    generatedBy: deps.user,
    groupName: deps.groupName,
    photoFolderUrl: backup.driveFolderId ? deps.drive.folderUrl(backup.driveFolderId) : undefined,
    attachmentUrl: (attachment) => {
      const fileName = attachmentFileNames.get(attachment);
      const id = fileName ? attachmentIds.get(fileName) : undefined;
      return id ? deps.drive.fileUrl(id) : undefined;
    },
  });
  let mapImage: Buffer | undefined;
  try {
    mapImage = await deps.renderMap(mapPoints(backup, backup.items));
  } catch (err) {
    console.warn(`archive map for ${firecallId} failed`, err);
  }
  if (!mapImage && mapPoints(backup, backup.items).length > 0) {
    warnings.push(
      'Die Übersichtskarte konnte nicht erstellt werden; der Bericht enthält die Koordinaten.',
    );
  }
  const pdf = await deps.renderPdf(report, {
    mapImage,
    footer: `${backup.name} · archiviert ${generatedAt.slice(0, 10)} · ${firecallId}`,
  });
  failIf(await deps.verifyPdf(pdf, report), 'Bericht unvollständig');

  // 5. Bericht und Sicherung hochladen
  await upload(folderId, ARCHIVE_PDF_FILE, pdf, 'application/pdf');
  const backupBytes = new TextEncoder().encode(JSON.stringify(backup));
  const backupUpload = await upload(folderId, ARCHIVE_BACKUP_FILE, backupBytes, 'application/json');
  const calculations = (backup.kostenersatz ?? []).filter((c) => !!c.id);
  if (deps.renderKostenersatz && calculations.length > 0) {
    const usedNames = new Set<string>();
    let kostenersatzFolder: string | undefined;
    for (const calc of calculations) {
      let rendered: { name: string; data: Uint8Array };
      try {
        rendered = await deps.renderKostenersatz(calc.id as string);
      } catch (err) {
        console.warn(`archive kostenersatz pdf ${calc.id} of ${firecallId} failed`, err);
        warnings.push(
          `Der Kostenersatz-Beleg ${calc.id} konnte nicht als PDF erstellt werden: ${(err as Error).message}`,
        );
        continue;
      }
      kostenersatzFolder ??= await deps.drive.ensureFolder(folderId, ARCHIVE_KOSTENERSATZ_FOLDER);
      let name = rendered.name;
      for (let n = 2; usedNames.has(name); n += 1) {
        name = rendered.name.replace(/\.pdf$/, `_${n}.pdf`);
      }
      usedNames.add(name);
      await upload(kostenersatzFolder, name, rendered.data, 'application/pdf');
    }
  }
  if (backup.driveFolderId) {
    try {
      await deps.drive.shortcut(folderId, 'Fotos', backup.driveFolderId);
    } catch (err) {
      console.warn(`archive photo shortcut for ${firecallId} failed`, err);
      warnings.push('Die Verknüpfung auf den Foto-Ordner konnte nicht angelegt werden.');
    }
  }

  // 6. Zurücklesen und prüfen
  const downloaded = await deps.drive.download(backupUpload.uploaded.id);
  const { problems } = verifyBackupFile({
    firecallId,
    uploaded: backupUpload.local,
    driveMd5: backupUpload.uploaded.md5Checksum,
    driveSize:
      backupUpload.uploaded.size === undefined ? undefined : Number(backupUpload.uploaded.size),
    downloaded,
    firestoreCounts,
    expectedAttachments: counts.attachments,
  });
  failIf(problems, 'Sicherung im Drive fehlerhaft');

  const info: FirecallArchiveInfo = {
    status: 'archived',
    archivedAt: generatedAt,
    archivedBy: deps.user,
    folderId,
    folderUrl: deps.drive.folderUrl(folderId),
    counts,
    files,
    ...(warnings.length ? { warnings } : {}),
  };

  // 6. Vermerk
  await deps.saveResult(info, {
    ...info,
    firecallId,
    name: backup.name,
    date: backup.date,
    group: backup.group,
  });
  return info;
}

export interface DeleteDeps {
  source: BackupSource;
  drive: Pick<ArchiveDriveOps, 'info' | 'download'>;
  /** Löscht den Einsatz mit allen Untersammlungen. */
  deleteFirestore(): Promise<void>;
  /** Löscht die Dateien des Einsatzes im Storage. */
  deleteStorage(): Promise<void>;
  markDeleted(deletedAt: string): Promise<void>;
  now?: () => Date;
}

/**
 * Prüft, ob die Archivierung im Drive noch vollständig ist und zum jetzigen
 * Stand in Firestore passt. Leer heißt: Löschen ist sicher.
 */
export async function verifyArchiveBeforeDelete(
  firecallId: string,
  firecall: Firecall,
  deps: Pick<DeleteDeps, 'source' | 'drive'>,
): Promise<string[]> {
  const archive = firecall.archive;
  if (!archive || archive.status !== 'archived') {
    return ['Einsatz ist nicht archiviert'];
  }
  if (firecall.readOnly !== true) {
    return [
      'Einsatz ist nicht auf „nur lesen" gesetzt — er könnte seit der Archivierung geändert worden sein',
    ];
  }

  const problems: string[] = [];
  for (const file of archive.files) {
    try {
      const info = await deps.drive.info(file.driveFileId);
      if (info.trashed) problems.push(`${file.name}: im Papierkorb`);
      problems.push(...verifyUploadedFile(file.name, file, info));
    } catch (err) {
      problems.push(`${file.name}: im Drive nicht lesbar (${err})`);
    }
  }
  if (problems.length > 0) return problems;

  const backupFile = archive.files.find((f) => f.name === ARCHIVE_BACKUP_FILE);
  if (!backupFile) return ['Sicherung fehlt im Archivvermerk'];

  // Gegen den *jetzigen* Stand zählen, nicht gegen die Zahlen von damals.
  const current = await collectCurrentIds(deps.source);
  const firestoreCounts = await countFirecallInFirestore(
    deps.source,
    current.drawingIds,
    current.historyIds,
  );
  const downloaded = await deps.drive.download(backupFile.driveFileId);
  const result = verifyBackupFile({
    firecallId,
    uploaded: { md5: backupFile.md5, size: backupFile.size },
    driveMd5: backupFile.md5,
    downloaded,
    firestoreCounts,
    expectedAttachments: archive.counts.attachments,
  });
  return result.problems;
}

async function collectCurrentIds(source: BackupSource) {
  const [items, history] = await Promise.all([
    source.readCollection(['item']),
    source.readCollection(['history']),
  ]);
  return {
    drawingIds: items.filter((d) => d.data.type === 'drawing').map((d) => d.id),
    historyIds: history.map((d) => d.id),
  };
}

export async function deleteArchivedFirecall(
  firecallId: string,
  firecall: Firecall,
  deps: DeleteDeps,
): Promise<void> {
  const problems = await verifyArchiveBeforeDelete(firecallId, firecall, deps);
  failIf(problems, 'Archiv nicht vollständig, Einsatz wird nicht gelöscht');
  // Erst der Storage: Scheitert er, steht der Einsatz noch und die Aktion
  // kann wiederholt werden. Umgekehrt blieben verwaiste Dateien zurück, die
  // niemand mehr einem Einsatz zuordnen kann.
  await deps.deleteStorage();
  await deps.deleteFirestore();
  await deps.markDeleted((deps.now ?? (() => new Date()))().toISOString());
}
