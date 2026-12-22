'use server';
import 'server-only';

import { getTranslations } from 'next-intl/server';
import { v4 as uuid } from 'uuid';
import { actionPermissionRequired } from '../../app/auth';
import type { Group } from '../../app/groups/groupTypes';
import { geraetLabel } from '../../common/atemschutz';
import {
  allInspectionImages,
  applyInspectionChange,
  calendarDay,
  closingError,
  defectDescription,
  deviceInspectors,
  isOpen,
  sanitizeInspectionImages,
  sanitizeInspectionTypes,
  startInspection as newInspection,
  type Inspection,
  type InspectionActor,
  type InspectionChange,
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
  asInspection,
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

type Session = Awaited<ReturnType<typeof actionGroupMemberRequired>>;

function actorOf(session: Session): InspectionActor {
  return {
    userId: session.user.id,
    userName: session.user.name ?? session.user.email ?? '',
    now: new Date().toISOString(),
  };
}

/**
 * Every member works on an open inspection; `canManage` marks those who may
 * also start, close, reopen and delete one.
 */
async function contributorRequired(
  groupId: string,
): Promise<{ session: Session; canManage: boolean }> {
  try {
    return {
      session: await actionPermissionRequired(groupId, 'atemschutz.pruefen', 'atemschutz'),
      canManage: true,
    };
  } catch {
    return { session: await actionGroupMemberRequired(groupId, 'atemschutz'), canManage: false };
  }
}

/** The stored fields: the id is the name of the document. */
function withoutId({ id: _id, ...inspection }: Inspection) {
  return inspection;
}

export interface StartInspectionResult extends InspectionActionResult {
  id?: string;
}

export async function startInspection(
  groupId: string,
  typeId: string,
): Promise<StartInspectionResult> {
  try {
    const session = await actionPermissionRequired(groupId, 'atemschutz.pruefen', 'atemschutz');
    const type = (await loadInspectionTypes(groupId)).find((e) => e.id === typeId && e.active);
    if (!type) return { success: false, error: 'typeMissing' };
    const id = uuid();
    await inspectionRef(groupId)
      .doc(id)
      .create(newInspection(type, calendarDay(new Date(), TIME_ZONE), actorOf(session)));
    return { success: true, id };
  } catch (err) {
    return failed('startInspection', err);
  }
}

export interface ChangeInspectionResult extends InspectionActionResult {
  /** Revision that contains the change. */
  revision?: number;
}

/** Applies one step to the current state of an open inspection. */
export async function changeInspection(
  groupId: string,
  id: string,
  change: InspectionChange,
): Promise<ChangeInspectionResult> {
  try {
    const { session, canManage } = await contributorRequired(groupId);
    if (change.kind === 'date' && !canManage) return { success: false, error: 'notPermitted' };
    const actor = actorOf(session);
    const [geraete, types] =
      change.kind === 'addDevice'
        ? await Promise.all([loadGeraete(groupId), loadInspectionTypes(groupId)])
        : [[], []];

    const ref = inspectionRef(groupId).doc(id);
    const { revision, dropped } = await firestore.runTransaction(async (transaction) => {
      const current = asInspection(await transaction.get(ref));
      if (!isOpen(current)) throw new Error('inspectionClosed');
      if (change.kind === 'removeDevice' && !canManage) {
        const device = current.devices.find((d) => d.geraetId === change.geraetId);
        // A helper takes back a wrong scan, not the work of somebody else.
        if (device?.points.some((p) => p.result)) throw new Error('removeNotPermitted');
      }
      const next = applyInspectionChange(current, change, {
        groupId,
        id,
        type: types.find((entry) => entry.id === current.typeId),
        geraet:
          change.kind === 'addDevice' ? geraete.find((g) => g.id === change.geraetId) : undefined,
      });
      const nextRevision = (current.revision ?? 0) + 1;
      transaction.set(ref, {
        ...withoutId(next),
        revision: nextRevision,
        updatedAt: actor.now,
        updatedBy: actor.userId,
      });
      const kept = new Set(allInspectionImages(next));
      return {
        revision: nextRevision,
        dropped: allInspectionImages(current).filter((path) => !kept.has(path)),
      };
    });
    await deleteMangelImages(dropped);
    return { success: true, revision };
  } catch (err) {
    // Without the name and the texts: only what tells one step from another.
    const { kind, pointId, result, value } = change as Record<string, unknown>;
    console.error('rejected change', JSON.stringify({ kind, pointId, result, value }));
    return failed('changeInspection', err);
  }
}

/**
 * Turns an open inspection into a proof. Every newly failed device gets a
 * defect in the same transaction — a proof without its defect, or the reverse,
 * must not exist.
 */
export async function closeInspection(
  groupId: string,
  id: string,
): Promise<InspectionActionResult> {
  try {
    const session = await actionPermissionRequired(groupId, 'atemschutz.pruefen', 'atemschutz');
    const actor = actorOf(session);
    const inspection = await loadInspection(groupId, id);
    if (!isOpen(inspection)) return { success: false, error: 'inspectionClosed' };
    const error = closingError(inspection, calendarDay(new Date(), TIME_ZONE));
    if (error) return { success: false, error };

    const labels = new Map((await loadGeraete(groupId)).map((g) => [g.id, geraetLabel(g)]));
    // The photos are copied before the transaction, which may run repeatedly.
    const defects = await Promise.all(
      inspection.devices
        .filter((device) => !device.passed && !device.mangelId)
        .map(async (device) => {
          const mangelId = uuid();
          return {
            mangelId,
            geraetId: device.geraetId,
            document: buildMangelDocument(
              {
                itemType: 'atemschutz',
                itemId: device.geraetId,
                description: defectDescription(inspection, device),
                images: await copyPhotosToDefect(groupId, mangelId, device.images ?? []),
                reportedByName: deviceInspectors(inspection, device).join(', '),
              },
              {
                type: 'atemschutz',
                id: device.geraetId,
                name: labels.get(device.geraetId) ?? device.label,
              },
              groupId,
              actor,
            ),
          };
        }),
    );
    const defectOf = new Map(defects.map((d) => [d.geraetId, d.mangelId]));
    const ref = inspectionRef(groupId).doc(id);
    const defectCollection = firestore
      .collection(GROUP_COLLECTION_ID)
      .doc(groupId)
      .collection(FAHRTENBUCH_MANGEL_COLLECTION_ID);

    await firestore.runTransaction(async (transaction) => {
      const current = asInspection(await transaction.get(ref));
      // Checked and reported was the state read above, nothing newer.
      if (!isOpen(current) || current.revision !== inspection.revision) {
        throw new Error('inspectionChanged');
      }
      for (const defect of defects) {
        transaction.set(defectCollection.doc(defect.mangelId), defect.document);
      }
      transaction.set(ref, {
        ...withoutId(current),
        status: 'closed',
        revision: (current.revision ?? 0) + 1,
        passed: current.devices.every((d) => d.passed),
        devices: current.devices.map((device) => {
          const mangelId = defectOf.get(device.geraetId);
          return mangelId ? { ...device, mangelId } : device;
        }),
        closedAt: actor.now,
        closedBy: actor.userId,
        closedByName: actor.userName,
        updatedAt: actor.now,
        updatedBy: actor.userId,
      });
    });
    return { success: true };
  } catch (err) {
    return failed('closeInspection', err);
  }
}

/** Opens a closed inspection for corrections; until closed again it is no proof. */
export async function reopenInspection(
  groupId: string,
  id: string,
): Promise<InspectionActionResult> {
  try {
    const session = await actionPermissionRequired(groupId, 'atemschutz.pruefen', 'atemschutz');
    const ref = inspectionRef(groupId).doc(id);
    await firestore.runTransaction(async (transaction) => {
      const current = asInspection(await transaction.get(ref));
      if (isOpen(current)) return;
      transaction.update(ref, {
        status: 'open',
        revision: (current.revision ?? 0) + 1,
        updatedAt: new Date().toISOString(),
        updatedBy: session.user.id,
      });
    });
    return { success: true };
  } catch (err) {
    return failed('reopenInspection', err);
  }
}

/** Soft delete: the document and its photos stay in the database. */
export async function deleteInspection(
  groupId: string,
  id: string,
): Promise<InspectionActionResult> {
  try {
    const session = await actionPermissionRequired(groupId, 'atemschutz.pruefen', 'atemschutz');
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
    const session = await actionPermissionRequired(groupId, 'atemschutz.pruefen', 'atemschutz');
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
    await actionGroupMemberRequired(groupId, 'atemschutz');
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
    await actionGroupMemberRequired(groupId, 'atemschutz');
    const inspection = await loadInspection(groupId, id);
    if (isOpen(inspection)) return { success: false, error: 'inspectionOpen' };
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
    const session = await actionGroupMemberRequired(groupId, 'atemschutz');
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
