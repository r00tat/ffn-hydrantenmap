'use server';
import 'server-only';

import { actionAdminRequired } from '../../app/auth';
import {
  DRIVE_CONFIG_COLLECTION_ID,
  DriveConfig,
  type DriveFolderCheck,
} from '../../common/drive';
import { inspectDriveFolder } from '../../server/drive/inspectFolder';
import { firestore } from '../../server/firebase/admin';

export async function getDriveConfig(
  groupId: string,
): Promise<DriveConfig | null> {
  await actionAdminRequired();
  const doc = await firestore
    .collection(DRIVE_CONFIG_COLLECTION_ID)
    .doc(groupId)
    .get();
  return doc.exists ? (doc.data() as DriveConfig) : null;
}

export async function saveDriveConfig(
  groupId: string,
  baseFolderId: string,
): Promise<void> {
  const session = await actionAdminRequired();
  const trimmed = baseFolderId.trim();
  if (!trimmed) {
    throw new Error('baseFolderId is required');
  }
  await firestore
    .collection(DRIVE_CONFIG_COLLECTION_ID)
    .doc(groupId)
    .set({
      groupId,
      baseFolderId: trimmed,
      updatedAt: new Date().toISOString(),
      updatedBy: session.user.email ?? '',
    } satisfies DriveConfig);
}

export async function deleteDriveConfig(groupId: string): Promise<void> {
  await actionAdminRequired();
  await firestore.collection(DRIVE_CONFIG_COLLECTION_ID).doc(groupId).delete();
}

export type { DriveFolderCheck } from '../../common/drive';

/**
 * Holt die Metadaten des Basisordners. Ohne diese Probe fällt eine falsch
 * kopierte ID erst beim ersten Upload auf — und dann dem Nutzer, nicht dem
 * Admin.
 */
export async function checkDriveFolder(
  baseFolderId: string,
): Promise<DriveFolderCheck> {
  await actionAdminRequired();
  return inspectDriveFolder(baseFolderId);
}
