'use server';
import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';
import { actionFirecallPermissionRequired, actionPermissionRequired } from '../../app/auth';
import {
  parseDriveFolderId,
  type DriveFolderCheck,
  type DriveFolderEntry,
} from '../../common/drive';
import {
  FIRECALL_ARCHIVE_COLLECTION_ID,
  FIRECALL_ARCHIVE_CONFIG_COLLECTION_ID,
  type FirecallArchiveConfig,
  type FirecallArchiveInfo,
  type FirecallArchiveRecord,
} from '../../common/firecallArchive';
import { adminBackupSource } from '../../server/archive/adminBackupSource';
import {
  archiveFirecall,
  deleteArchivedFirecall,
  type ArchiveDriveOps,
} from '../../server/archive/archiveFirecall';
import { resolveArchiveTarget } from '../../server/archive/archiveTarget';
import {
  downloadDriveFile,
  driveFileUrl,
  driveFolderUrl,
  ensureFirecallArchiveFolder,
  ensureShortcut,
  ensureSubfolder,
  getDriveFileInfo,
  uploadToFolder,
} from '../../server/archive/driveArchive';
import { ArchiveError } from '../../server/archive/firecallBackup';
import { renderArchivePdf, verifyArchivePdf } from '../../server/archive/renderArchivePdf';
import { renderStaticMap } from '../../server/archive/staticMap';
import { driveServiceAccountEmail } from '../../server/auth/driveAuth';
import { driveClient } from '../../server/drive/driveClient';
import { inspectDriveFolder } from '../../server/drive/inspectFolder';
import { listDriveFolders } from '../../server/drive/listFolders';
import { firestore } from '../../server/firebase/admin';
import {
  kostenersatzPdfFileName,
  loadKostenersatzCalculation,
  renderKostenersatzPdf,
} from '../../server/kostenersatz/renderKostenersatzPdf';
import { getDefaultStorageBucket } from '../../server/firebase/storageBucket';
import { FIRECALL_COLLECTION_ID, type Firecall } from '../firebase/firestore';

/**
 * Archiv-Aktionen eines Einsatzes. Alle verlangen `gruppe.manage` in der
 * Gruppe des Einsatzes (globaler Admin eingeschlossen) — dieselbe Hürde wie
 * das Löschen eines Einsatzes. Hintergrund: docs/einsatz-archiv.md.
 *
 * Fehler kommen als Ergebnis zurück und nicht als Ausnahme: Next.js ersetzt
 * die Meldung einer geworfenen Ausnahme in der Produktion durch einen
 * allgemeinen Text, und gerade bei einer gescheiterten Prüfung muss der
 * Gruppen-Admin lesen können, *was* nicht stimmt.
 */
export type ArchiveActionResult<T = undefined> =
  { ok: true; value: T } | { ok: false; code: string; message: string };

function failure(err: unknown): { ok: false; code: string; message: string } {
  console.error('firecall archive action failed', err);
  if (err instanceof ArchiveError) {
    return { ok: false, code: err.code, message: err.message };
  }
  return { ok: false, code: 'error', message: err instanceof Error ? err.message : String(err) };
}

const callDoc = (firecallId: string) =>
  firestore.collection(FIRECALL_COLLECTION_ID).doc(firecallId);

/**
 * Einsatz auf „nur lesen" setzen oder wieder freigeben.
 *
 * Wer einen archivierten Einsatz wieder freigibt, macht die Archivierung
 * ungültig: Der Einsatz kann sich danach ändern, und ein Löschen nach der
 * alten Archivierung verlöre diese Änderungen. Der Vermerk am Einsatz fällt
 * deshalb weg; der Drive-Ordner und der Archivvermerk der Gruppe bleiben.
 */
export async function setFirecallReadOnly(
  firecallId: string,
  readOnly: boolean,
): Promise<ArchiveActionResult> {
  try {
    const { session } = await actionFirecallPermissionRequired(firecallId, 'gruppe.manage');
    const now = new Date().toISOString();
    const user = session.user.email ?? '';
    await callDoc(firecallId).update(
      readOnly
        ? { readOnly: true, readOnlyAt: now, readOnlyBy: user, updatedAt: now, updatedBy: user }
        : {
            readOnly: false,
            readOnlyAt: FieldValue.delete(),
            readOnlyBy: FieldValue.delete(),
            archive: FieldValue.delete(),
            updatedAt: now,
            updatedBy: user,
          },
    );
    return { ok: true, value: undefined };
  } catch (err) {
    return failure(err);
  }
}

async function archiveFolderFor(groupId: string): Promise<string | undefined> {
  const doc = await firestore.collection(FIRECALL_ARCHIVE_CONFIG_COLLECTION_ID).doc(groupId).get();
  return doc.exists ? (doc.data() as FirecallArchiveConfig).archiveFolderId : undefined;
}

async function groupName(groupId: string): Promise<string | undefined> {
  const doc = await firestore.collection('groups').doc(groupId).get();
  return (doc.data()?.name as string | undefined) ?? undefined;
}

function driveOps(): ArchiveDriveOps {
  const drive = driveClient();
  return {
    ensureFolder: (parent, name) => ensureSubfolder(drive, parent, name),
    ensureFirecallFolder: (parent, name, firecallId, previousId) =>
      ensureFirecallArchiveFolder(drive, parent, name, firecallId, previousId),
    upload: (folder, name, data, mime) => uploadToFolder(drive, folder, name, data, mime),
    info: (fileId) => getDriveFileInfo(drive, fileId),
    download: (fileId) => downloadDriveFile(drive, fileId),
    shortcut: (folder, name, target) => ensureShortcut(drive, folder, name, target),
    folderUrl: driveFolderUrl,
    fileUrl: driveFileUrl,
  };
}

/**
 * Einsatz als PDF, Sicherung und Anhänge ins Drive exportieren und prüfen.
 *
 * Ohne `targetFolder` landet der Einsatz im Standardordner der Gruppe unter
 * einem Jahresordner. Mit `targetFolder` (ID oder Drive-Link) legt der Server
 * den Einsatz-Ordner direkt dort an — nach derselben Prüfung des Ordners wie
 * beim Speichern des Standardordners.
 *
 * `fallbackFolder` ist der im Dialog angezeigte Standardordner einer anderen
 * Gruppe (Sammelaktion über mehrere Gruppen). Er gilt nur, wenn die Gruppe des
 * Einsatzes keinen eigenen Archivordner hat, und wie ein Standardordner mit
 * Jahresordner.
 */
export async function archiveFirecallToDrive(
  firecallId: string,
  targetFolder?: string,
  fallbackFolder?: string,
): Promise<ArchiveActionResult<FirecallArchiveInfo>> {
  try {
    const { session, firecall } = await actionFirecallPermissionRequired(
      firecallId,
      'gruppe.manage',
    );
    if (firecall.readOnly !== true) {
      throw new ArchiveError(
        'notReadOnly',
        'Der Einsatz muss zuerst auf „nur lesen" gesetzt werden.',
      );
    }
    const group = firecall.group as string;
    const target = resolveArchiveTarget({
      chosen: targetFolder ? parseDriveFolderId(targetFolder) : '',
      groupDefault: await archiveFolderFor(group),
      fallback: fallbackFolder ? parseDriveFolderId(fallbackFolder) : '',
    });
    if (!target) {
      throw new ArchiveError(
        'driveNotConfigured',
        `Für die Gruppe ${group} ist kein Archivordner eingetragen, und es wurde keiner gewählt.`,
      );
    }
    const archiveFolderId = target.folderId;
    if (target.needsCheck) {
      const check = await inspectDriveFolder(archiveFolderId);
      if (!check.success) {
        throw new ArchiveError(
          'driveNotConfigured',
          `Der gewählte Ordner ist nicht erreichbar: ${check.error ?? archiveFolderId}`,
        );
      }
    }

    const info = await archiveFirecall(firecallId, {
      source: adminBackupSource(firecallId),
      drive: driveOps(),
      archiveFolderId,
      yearFolder: target.yearFolder,
      renderMap: (features) => renderStaticMap(features),
      renderPdf: (report, options) => renderArchivePdf(report, options),
      verifyPdf: (pdf, report) => verifyArchivePdf(pdf, report),
      // Der Beleg je Berechnung, wie ihn der Kostenersatz-Download liefert. Das
      // Archiv enthält die Berechnungen ohnehin vollständig (Sicherung, Bericht);
      // `gruppe.manage` genügt daher wie für die übrige Sicherung.
      renderKostenersatz: async (calculationId) => {
        const calculation = await loadKostenersatzCalculation(firecallId, calculationId);
        if (!calculation) throw new Error(`calculation ${calculationId} not found`);
        const data = await renderKostenersatzPdf(firecall as Firecall, calculation);
        return { name: kostenersatzPdfFileName(firecall as Firecall, calculation), data };
      },
      user: session.user.email ?? '',
      groupName: await groupName(group),
      saveResult: async (result, record) => {
        const batch = firestore.batch();
        batch.update(callDoc(firecallId), { archive: result });
        batch.set(firestore.collection(FIRECALL_ARCHIVE_COLLECTION_ID).doc(firecallId), record);
        await batch.commit();
      },
    });
    return { ok: true, value: info };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Einsatz löschen — nur nach erfolgreicher Archivierung und nachdem die
 * Archivierung im Drive gerade eben noch einmal geprüft wurde.
 */
export async function deleteArchivedFirecallAction(
  firecallId: string,
): Promise<ArchiveActionResult> {
  try {
    const { session, firecall } = await actionFirecallPermissionRequired(
      firecallId,
      'gruppe.manage',
    );
    await deleteArchivedFirecall(firecallId, firecall as Firecall, {
      source: adminBackupSource(firecallId),
      drive: driveOps(),
      deleteStorage: async () => {
        const bucket = await getDefaultStorageBucket();
        await bucket.deleteFiles({ prefix: `firecall/${firecallId}/` });
      },
      deleteFirestore: () => firestore.recursiveDelete(callDoc(firecallId)),
      markDeleted: async (deletedAt) => {
        await firestore
          .collection(FIRECALL_ARCHIVE_COLLECTION_ID)
          .doc(firecallId)
          .set(
            { status: 'deleted', deletedAt, deletedBy: session.user.email ?? '' },
            { merge: true },
          );
      },
    });
    return { ok: true, value: undefined };
  } catch (err) {
    return failure(err);
  }
}

export async function getArchiveConfig(
  groupId: string,
): Promise<ArchiveActionResult<FirecallArchiveConfig | null>> {
  try {
    await actionPermissionRequired(groupId, 'gruppe.manage');
    const doc = await firestore
      .collection(FIRECALL_ARCHIVE_CONFIG_COLLECTION_ID)
      .doc(groupId)
      .get();
    return { ok: true, value: doc.exists ? (doc.data() as FirecallArchiveConfig) : null };
  } catch (err) {
    return failure(err);
  }
}

/** Archivordner prüfen und speichern; leer entfernt ihn. */
export async function saveArchiveConfig(
  groupId: string,
  archiveFolderId: string,
): Promise<ArchiveActionResult<DriveFolderCheck | null>> {
  try {
    const session = await actionPermissionRequired(groupId, 'gruppe.manage');
    const ref = firestore.collection(FIRECALL_ARCHIVE_CONFIG_COLLECTION_ID).doc(groupId);
    const trimmed = archiveFolderId.trim();
    if (!trimmed) {
      await ref.delete();
      return { ok: true, value: null };
    }
    const check = await inspectDriveFolder(trimmed);
    if (!check.success) return { ok: true, value: check };
    await ref.set({
      groupId,
      archiveFolderId: trimmed,
      updatedAt: new Date().toISOString(),
      updatedBy: session.user.email ?? '',
    } satisfies FirecallArchiveConfig);
    return { ok: true, value: check };
  } catch (err) {
    return failure(err);
  }
}

/** Archivvermerke der Gruppe, neueste zuerst — auch die gelöschter Einsätze. */
export async function listArchiveRecords(
  groupId: string,
): Promise<ArchiveActionResult<FirecallArchiveRecord[]>> {
  try {
    await actionPermissionRequired(groupId, 'gruppe.manage');
    const snapshot = await firestore
      .collection(FIRECALL_ARCHIVE_COLLECTION_ID)
      .where('group', '==', groupId)
      .get();
    const records = snapshot.docs
      .map((d) => d.data() as FirecallArchiveRecord)
      .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
    return { ok: true, value: records };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Ordner für den Drive-Picker: ohne `parentId` die Shared Drives des
 * Dienstkontos, sonst die Unterordner. Nur Ordnernamen, keine Dateien.
 */
export async function listArchiveDriveFolders(
  groupId: string,
  parentId?: string,
): Promise<ArchiveActionResult<DriveFolderEntry[]>> {
  try {
    await actionPermissionRequired(groupId, 'gruppe.manage');
    return { ok: true, value: await listDriveFolders(parentId) };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Adresse des Dienstkontos, mit der ein Ordner geteilt sein muss, damit er im
 * Drive-Picker erscheint und das Archiv hineinschreiben kann.
 */
export async function getArchiveServiceAccount(
  groupId: string,
): Promise<ArchiveActionResult<string | null>> {
  try {
    await actionPermissionRequired(groupId, 'gruppe.manage');
    return { ok: true, value: await driveServiceAccountEmail() };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Ordner aus einem eingefügten Link oder einer ID für den Drive-Picker öffnen.
 * Für Ordner, die nur einzeln mit dem Dienstkonto geteilt sind und deshalb
 * unter den Shared Drives nicht auftauchen. Der Ordner muss in einem Shared
 * Drive liegen: In „Meine Ablage" hat das Dienstkonto keinen Speicherplatz.
 */
export async function openArchiveDriveFolder(
  groupId: string,
  input: string,
): Promise<ArchiveActionResult<{ id: string; name: string }>> {
  try {
    await actionPermissionRequired(groupId, 'gruppe.manage');
    const id = parseDriveFolderId(input);
    if (!id) return { ok: false, code: 'notFound', message: 'empty folder id' };
    const check = await inspectDriveFolder(id);
    if (!check.success) {
      return {
        ok: false,
        code: check.error === 'notAFolder' ? 'notAFolder' : 'notFound',
        message: check.error ?? 'folder not reachable',
      };
    }
    if (!check.inSharedDrive) {
      return { ok: false, code: 'notInSharedDrive', message: 'folder is not in a shared drive' };
    }
    return { ok: true, value: { id, name: check.folderName ?? id } };
  } catch (err) {
    return failure(err);
  }
}
