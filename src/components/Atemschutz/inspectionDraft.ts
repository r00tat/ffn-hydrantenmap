import {
  emptyInspectedDevice,
  type DeviceDraft,
  type Inspection,
  type InspectionInput,
  type InspectionType,
} from '../../common/atemschutzInspection';
import type { AtemschutzGeraet } from '../../common/atemschutz';

/** Form state of the inspection dialog. */
export interface InspectionDraft {
  typeId: string;
  date: string;
  inspectorName: string;
  remark: string;
  images: string[];
  devices: DeviceDraft[];
}

const storageKey = (groupId: string) => `atemschutz.pruefung.draft.${groupId}`;

export function draftFromInspection(inspection: Inspection): InspectionDraft {
  return {
    typeId: inspection.typeId,
    date: inspection.date,
    inspectorName: inspection.inspectorName,
    remark: inspection.remark ?? '',
    images: inspection.images ?? [],
    devices: inspection.devices,
  };
}

export function inputFromDraft(draft: InspectionDraft): InspectionInput {
  return {
    typeId: draft.typeId,
    date: draft.date,
    inspectorName: draft.inspectorName,
    remark: draft.remark,
    images: draft.images,
    devices: draft.devices.map(({ geraetId, points, remark, images }) => ({
      geraetId,
      points: points.map(({ id, result, value }) => ({
        id,
        ...(result ? { result } : {}),
        ...(value != null ? { value } : {}),
      })),
      ...(remark ? { remark } : {}),
      ...(images ? { images } : {}),
    })),
  };
}

/** Saves the unfinished form on this device; photos are not part of it. */
export function storeDraft(groupId: string, draft: InspectionDraft): void {
  try {
    const devices = draft.devices.map((device) => ({ ...device, images: undefined }));
    localStorage.setItem(storageKey(groupId), JSON.stringify({ ...draft, images: [], devices }));
  } catch (err) {
    // Storage full or blocked: the form itself still works.
    console.warn('inspection draft not stored', err);
  }
}

export function clearDraft(groupId: string): void {
  try {
    localStorage.removeItem(storageKey(groupId));
  } catch {
    // Nothing to clean up without storage.
  }
}

/**
 * The stored draft, fitted to the current configuration: check points are taken
 * from today's inspection type, results are kept by point id, and devices that
 * no longer exist are dropped. The server would reject anything else.
 */
export function loadDraft(
  groupId: string,
  types: InspectionType[],
  geraete: AtemschutzGeraet[],
): InspectionDraft | undefined {
  try {
    const raw = localStorage.getItem(storageKey(groupId));
    if (!raw) return undefined;
    const stored = JSON.parse(raw) as InspectionDraft;
    const type = types.find((entry) => entry.active && entry.id === stored.typeId);
    if (!type) return undefined;
    const devices = stored.devices.flatMap((device): DeviceDraft[] => {
      const geraet = geraete.find((g) => g.id === device.geraetId);
      if (!geraet) return [];
      const fresh = emptyInspectedDevice(geraet, type);
      if (fresh.points.length === 0) return [];
      return [
        {
          ...fresh,
          ...(device.remark ? { remark: device.remark } : {}),
          points: fresh.points.map((point) => {
            const old = device.points.find((p) => p.id === point.id);
            return {
              ...point,
              ...(old?.result ? { result: old.result } : {}),
              ...(point.unit && old?.value != null ? { value: old.value } : {}),
            };
          }),
        },
      ];
    });
    return devices.length > 0 ? { ...stored, images: [], devices } : undefined;
  } catch {
    return undefined;
  }
}
