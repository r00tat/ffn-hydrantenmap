import 'server-only';

import type { DocumentSnapshot } from 'firebase-admin/firestore';
import {
  allInspectionImages,
  DEFAULT_INSPECTION_TYPES,
  INSPECTION_COLLECTION_ID,
  INSPECTION_TYPES_DOC,
  isOpen,
  type Inspection,
  type InspectionType,
} from '../../common/atemschutzInspection';
import { GROUP_CONFIG_COLLECTION_ID, logoFormatOf, type PdfLogo } from '../../common/groupStammdaten';
import { mangelImagePath } from '../../common/mangel';
import { firestore } from '../../server/firebase/admin';
import { getDefaultStorageBucket } from '../../server/firebase/storageBucket';
import { GROUP_COLLECTION_ID } from '../firebase/firestore';

/**
 * Firestore and storage access for the inspections. Separate from
 * `inspectionActions.ts` because every export of a `'use server'` file becomes
 * a callable endpoint.
 */

/** Photos per PDF; react-pdf keeps all of them in memory at once. */
export const MAX_PDF_PHOTOS = 24;
const MAX_PDF_PHOTO_BYTES = 5 * 1024 * 1024;

function groupRef(groupId: string) {
  return firestore.collection(GROUP_COLLECTION_ID).doc(groupId);
}

export function inspectionRef(groupId: string) {
  return groupRef(groupId).collection(INSPECTION_COLLECTION_ID);
}

export function inspectionTypesRef(groupId: string) {
  return groupRef(groupId).collection(GROUP_CONFIG_COLLECTION_ID).doc(INSPECTION_TYPES_DOC);
}

export async function loadInspectionTypes(groupId: string): Promise<InspectionType[]> {
  const doc = await inspectionTypesRef(groupId).get();
  return (doc.data()?.types as InspectionType[] | undefined) ?? DEFAULT_INSPECTION_TYPES;
}

export async function loadInspection(groupId: string, id: string): Promise<Inspection> {
  return asInspection(await inspectionRef(groupId).doc(id).get());
}

/** The inspection, or an error key: a deleted one counts as missing. */
export function asInspection(doc: DocumentSnapshot): Inspection {
  const data = doc.data() as Inspection | undefined;
  if (!doc.exists || !data || data.deleted) throw new Error('inspectionGone');
  return { ...data, id: doc.id };
}

export async function loadInspectionsOfYear(
  groupId: string,
  year: number,
): Promise<Inspection[]> {
  const snapshot = await inspectionRef(groupId)
    .where('date', '>=', `${year}-01-01`)
    .where('date', '<=', `${year}-12-31`)
    .orderBy('date', 'asc')
    .get();
  return snapshot.docs
    .map((d) => ({ ...(d.data() as Inspection), id: d.id }))
    .filter((i) => !i.deleted && !isOpen(i));
}

/**
 * Copies the photos of a failed device into the folder of its defect. A copy
 * and not a reference: deleting the defect removes its files, and the proof
 * must keep its own. A failed copy costs the photo, never the inspection.
 */
export async function copyPhotosToDefect(
  groupId: string,
  mangelId: string,
  paths: string[],
): Promise<string[]> {
  if (paths.length === 0) return [];
  const bucket = await getDefaultStorageBucket();
  const copied = await Promise.all(
    paths.map(async (path) => {
      const target = mangelImagePath(groupId, mangelId, path.split('/').at(-1) ?? '');
      try {
        await bucket.file(path).copy(bucket.file(target));
        return target;
      } catch (err) {
        console.error('copyPhotosToDefect failed', err, path);
        return undefined;
      }
    }),
  );
  return copied.filter((path): path is string => !!path);
}

export interface PdfPhotos {
  byPath: Map<string, PdfLogo>;
  /** Photos that are missing on the printout. */
  omitted: number;
}

/** The photos react-pdf can print (JPEG, PNG), up to the memory limits. */
export async function loadPdfPhotos(inspection: Inspection): Promise<PdfPhotos> {
  const paths = allInspectionImages(inspection);
  const byPath = new Map<string, PdfLogo>();
  if (paths.length === 0) return { byPath, omitted: 0 };
  const bucket = await getDefaultStorageBucket();
  await Promise.all(
    paths.slice(0, MAX_PDF_PHOTOS).map(async (path) => {
      try {
        const file = bucket.file(path);
        const [metadata] = await file.getMetadata();
        const format = logoFormatOf(metadata.contentType ?? undefined);
        if (!format || Number(metadata.size ?? 0) > MAX_PDF_PHOTO_BYTES) return;
        const [data] = await file.download();
        byPath.set(path, { data, format });
      } catch (err) {
        console.error('loadPdfPhotos failed', err, path);
      }
    }),
  );
  return { byPath, omitted: paths.length - byPath.size };
}
