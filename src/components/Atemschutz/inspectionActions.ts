'use server';
import 'server-only';

import { getTranslations } from 'next-intl/server';
import { v4 as uuid } from 'uuid';
import { actionPermissionRequired } from '../../app/auth';
import type { Group } from '../../app/groups/groupTypes';
import { geraetLabel, type AtemschutzGeraet } from '../../common/atemschutz';
import {
  allInspectionImages,
  buildInspection,
  calendarDay,
  defectDescription,
  sanitizeInspectionImages,
  sanitizeInspectionTypes,
  validateInspectionInput,
  type InspectionInput,
  type InspectionType,
} from '../../common/atemschutzInspection';
import { absenderNameOf } from '../../common/groupStammdaten';
import { buildMangelDocument, FAHRTENBUCH_MANGEL_COLLECTION_ID } from '../../common/mangel';
import { firestore } from '../../server/firebase/admin';
import {
  loadGroupFeuerwehrName,
  loadGroupStammdaten,
  loadStammdatenLogo,
} from '../../server/groups/stammdatenStore';
import { actionErrorKey } from '../Fahrtenbuch/actionErrorKey';
import { actionGroupMemberRequired } from '../Fahrtenbuch/authGuards';
import { deleteMangelImages, signMangelImages } from '../Fahrtenbuch/mangelImageStore';
import { GROUP_COLLECTION_ID } from '../firebase/firestore';
import { loadGeraete } from './atemschutzStammdaten';
import type { FuellprotokollTranslate } from './fuellprotokollExportModel';
import { buildInspectionYearExport } from './inspectionExportModel';
import {
  copyPhotosToDefect,
  inspectionRef,
  inspectionTypesRef,
  loadInspection,
  loadInspectionsOfYear,
  loadInspectionTypes,
  loadPdfPhotos,
} from './inspectionStore';
import { renderFuellprotokollPdf } from './renderFuellprotokollPdf';
import { renderInspectionPdf } from './renderInspectionPdf';

const TIME_ZONE = 'Europe/Vienna';
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export interface InspectionActionResult {
  success: boolean;
  /** Key below `atemschutz.pruefung.errors`. */
  error?: string;
}

export interface InspectionPdfResult extends InspectionActionResult {
  fileName?: string;
  pdfBase64?: string;
}

function failed(name: string, err: unknown): InspectionActionResult {
  console.error(`${name} failed`, err);
  return { success: false, error: actionErrorKey(err) };
}

/**
 * Creates or changes an inspection.
 *
 * The client chooses the id because the photos are uploaded into the folder of
 * the inspection before the document exists. Every newly failed device gets a
 * defect in the same batch — a proof without its defect, or the reverse, must
 * not exist.
 */
export async function saveInspection(
  groupId: string,
  id: string,
  input: InspectionInput,
  mode: 'create' | 'update',
): Promise<InspectionActionResult> {
  try {
    const session = await actionPermissionRequired(groupId, 'atemschutz.pruefen');
    if (!UUID_RE.test(id ?? '')) return { success: false, error: 'saveFailed' };

    const [error] = validateInspectionInput(input, calendarDay(new Date(), TIME_ZONE));
    if (error) return { success: false, error };

    const previous = mode === 'update' ? await loadInspection(groupId, id) : undefined;
    const typeId = previous?.typeId ?? input.typeId;
    const type =
      (await loadInspectionTypes(groupId)).find((entry) => entry.id === typeId) ??
      // The type was removed since: the stored devices stay editable.
      (previous && { id: typeId, name: previous.typeName, active: false, checks: {} });
    if (!type) return { success: false, error: 'typeMissing' };

    const geraete = new Map<string, AtemschutzGeraet>(
      (await loadGeraete(groupId)).map((g) => [g.id as string, g]),
    );
    const actor = {
      userId: session.user.id,
      userName: session.user.name ?? session.user.email ?? '',
      now: new Date().toISOString(),
    };
    const inspection = buildInspection(input, { id, groupId, type, geraete, actor, previous });

    const batch = firestore.batch();
    const defects = firestore
      .collection(GROUP_COLLECTION_ID)
      .doc(groupId)
      .collection(FAHRTENBUCH_MANGEL_COLLECTION_ID);
    for (const device of inspection.devices) {
      if (device.passed || device.mangelId) continue;
      const mangelId = uuid();
      const geraet = geraete.get(device.geraetId);
      batch.set(
        defects.doc(mangelId),
        buildMangelDocument(
          {
            itemType: 'atemschutz',
            itemId: device.geraetId,
            description: defectDescription(inspection, device),
            images: await copyPhotosToDefect(groupId, mangelId, device.images ?? []),
            reportedByName: inspection.inspectorName,
          },
          {
            type: 'atemschutz',
            id: device.geraetId,
            name: geraet ? geraetLabel(geraet) : device.label,
          },
          groupId,
          actor,
        ),
      );
      device.mangelId = mangelId;
    }
    const ref = inspectionRef(groupId).doc(id);
    if (previous) batch.set(ref, inspection);
    else batch.create(ref, inspection);
    await batch.commit();

    if (previous) {
      const kept = new Set(allInspectionImages(inspection));
      await deleteMangelImages(allInspectionImages(previous).filter((path) => !kept.has(path)));
    }
    return { success: true };
  } catch (err) {
    return failed('saveInspection', err);
  }
}

/** Soft delete: the document and its photos stay in the database. */
export async function deleteInspection(
  groupId: string,
  id: string,
): Promise<InspectionActionResult> {
  try {
    const session = await actionPermissionRequired(groupId, 'atemschutz.pruefen');
    await loadInspection(groupId, id);
    await inspectionRef(groupId).doc(id).update({
      deleted: true,
      deletedAt: new Date().toISOString(),
      deletedBy: session.user.id,
    });
    return { success: true };
  } catch (err) {
    return failed('deleteInspection', err);
  }
}

export async function saveInspectionTypes(
  groupId: string,
  types: InspectionType[],
): Promise<InspectionActionResult> {
  try {
    const session = await actionPermissionRequired(groupId, 'atemschutz.pruefen');
    await inspectionTypesRef(groupId).set({
      types: sanitizeInspectionTypes(types),
      updatedAt: new Date().toISOString(),
      updatedBy: session.user.id,
    });
    return { success: true };
  } catch (err) {
    return failed('saveInspectionTypes', err);
  }
}

export interface InspectionImageUrlsResult extends InspectionActionResult {
  urls?: Record<string, string>;
}

/** Short-lived read URLs; storage.rules deny reading to every client. */
export async function inspectionImageUrls(
  groupId: string,
  id: string,
): Promise<InspectionImageUrlsResult> {
  try {
    await actionGroupMemberRequired(groupId);
    const inspection = await loadInspection(groupId, id);
    const paths = [inspection.images, ...inspection.devices.map((d) => d.images)].flatMap(
      (images) => sanitizeInspectionImages(images, groupId, id),
    );
    const urls = await signMangelImages(paths);
    return {
      success: true,
      urls: Object.fromEntries(paths.map((path, index) => [path, urls[index]])),
    };
  } catch (err) {
    return failed('inspectionImageUrls', err);
  }
}

async function exportTranslate(): Promise<FuellprotokollTranslate> {
  const t = await getTranslations('atemschutz');
  // The catalog types `t`; the export models use plain keys to stay testable.
  return (key, values) => t(key as Parameters<typeof t>[0], values as never);
}

/** Printout of one inspection. Reading is open to every member of the group. */
export async function exportInspectionPdf(
  groupId: string,
  id: string,
): Promise<InspectionPdfResult> {
  try {
    await actionGroupMemberRequired(groupId);
    const inspection = await loadInspection(groupId, id);
    const [stammdaten, feuerwehrName, photos, t] = await Promise.all([
      loadGroupStammdaten(groupId),
      loadGroupFeuerwehrName(groupId),
      loadPdfPhotos(inspection),
      exportTranslate(),
    ]);
    const pdf = await renderInspectionPdf({
      inspection,
      sender: absenderNameOf(stammdaten, feuerwehrName),
      logo: await loadStammdatenLogo(stammdaten),
      photos,
      t,
    });
    return {
      success: true,
      fileName: `atemschutzpruefung_${inspection.date}_${id.slice(0, 8)}.pdf`,
      pdfBase64: Buffer.from(pdf).toString('base64'),
    };
  } catch (err) {
    return failed('exportInspectionPdf', err);
  }
}

/** Year report: overview per device, then every inspected device by date. */
export async function exportInspectionYearPdf(
  groupId: string,
  year: number,
): Promise<InspectionPdfResult> {
  try {
    const session = await actionGroupMemberRequired(groupId);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return { success: false, error: 'yearInvalid' };
    }
    const [inspections, geraete, types, groupDoc, t] = await Promise.all([
      loadInspectionsOfYear(groupId, year),
      loadGeraete(groupId),
      loadInspectionTypes(groupId),
      firestore.collection(GROUP_COLLECTION_ID).doc(groupId).get(),
      exportTranslate(),
    ]);
    const models = buildInspectionYearExport(
      {
        year,
        inspections,
        geraete,
        types,
        groupName: (groupDoc.data() as Group | undefined)?.name ?? groupId,
        generatedOn: calendarDay(new Date(), TIME_ZONE),
        generatedBy: session.user.name ?? undefined,
      },
      t,
    );
    const pdf = await renderFuellprotokollPdf(models, (page, total) =>
      t('export.page', { page, total }),
    );
    return {
      success: true,
      fileName: `atemschutzpruefungen_${year}.pdf`,
      pdfBase64: Buffer.from(pdf).toString('base64'),
    };
  } catch (err) {
    return failed('exportInspectionYearPdf', err);
  }
}
