/**
 * Recurring inspections of breathing apparatus — types and pure logic.
 *
 * An inspection covers several devices (apparatus, mask, cylinders) and is a
 * proof for the official audit: device names and check points are copied into
 * the document, so a later change of the master data or the inspection types
 * does not rewrite what was inspected. Background: docs/atemschutz-pruefungen.md.
 */

import {
  ATEMSCHUTZ_GERAET_TYPEN,
  geraetLabel,
  type AtemschutzGeraet,
  type AtemschutzGeraetTyp,
} from './atemschutz';
import { MANGEL_MAX_IMAGE_BYTES, sanitizeMangelFileName } from './mangel';

/** Subcollection of `groups/{groupId}`. */
export const INSPECTION_COLLECTION_ID = 'atemschutzPruefung';
/** Document in `groups/{groupId}/groupConfig` holding the inspection types. */
export const INSPECTION_TYPES_DOC = 'atemschutzPruefarten';

export const INSPECTION_MAX_DEVICES = 200;
/** Per inspection and, separately, per device. */
export const INSPECTION_MAX_IMAGES = 10;
/** Mirrors `storage.rules`; the photos share the preparation of the defect photos. */
export const INSPECTION_MAX_IMAGE_BYTES = MANGEL_MAX_IMAGE_BYTES;

export type PointResult = 'ok' | 'defect' | 'na';
export const POINT_RESULTS: PointResult[] = ['ok', 'defect', 'na'];

export interface CheckPoint {
  id: string;
  label: string;
  /** Set when the point takes a measured value, e.g. "bar". */
  unit?: string;
}

export interface InspectionType {
  id: string;
  name: string;
  /** Missing: no recurring inspection, the type never becomes due. */
  intervalMonths?: number;
  active: boolean;
  /** A device type is covered when it has at least one check point. */
  checks: Partial<Record<AtemschutzGeraetTyp, CheckPoint[]>>;
}

export interface InspectedPoint extends CheckPoint {
  result: PointResult;
  value?: number;
}

export interface InspectedDevice {
  geraetId: string;
  typ: AtemschutzGeraetTyp;
  label: string;
  points: InspectedPoint[];
  passed: boolean;
  remark?: string;
  images?: string[];
  /** Defect created from this result (`groups/{groupId}/mangel`). */
  mangelId?: string;
}

export interface Inspection {
  id?: string;
  typeId: string;
  typeName: string;
  /** Calendar day `YYYY-MM-DD`, without a time zone. */
  date: string;
  inspectorName: string;
  remark?: string;
  images?: string[];
  devices: InspectedDevice[];
  passed: boolean;
  /** Soft delete: a proof disappears from the lists, not from the database. */
  deleted: boolean;
  deletedAt?: string;
  deletedBy?: string;
  createdAt: string;
  createdBy: string;
  createdByName: string;
  updatedAt: string;
  updatedBy: string;
}

export interface InspectionDeviceInput {
  geraetId: string;
  points: { id: string; result?: PointResult; value?: number }[];
  remark?: string;
  images?: string[];
}

export interface InspectionInput {
  typeId: string;
  date: string;
  inspectorName: string;
  remark?: string;
  images?: string[];
  devices: InspectionDeviceInput[];
}

/** Form state: like `InspectedDevice`, but a point may still be open. */
export interface DeviceDraft {
  geraetId: string;
  typ: AtemschutzGeraetTyp;
  label: string;
  points: (CheckPoint & { result?: PointResult; value?: number })[];
  remark?: string;
  images?: string[];
}

/**
 * Starting point for a group without its own configuration. Not a statement
 * about any standard — each group adapts names, intervals and points.
 */
export const DEFAULT_INSPECTION_TYPES: InspectionType[] = [
  {
    id: 'monat',
    name: 'Monatsprüfung',
    intervalMonths: 1,
    active: true,
    checks: {
      pressluftatmer: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'hochdruck', label: 'Hochdruck-Dichtheit', unit: 'bar' },
        { id: 'warnsignal', label: 'Warnsignal', unit: 'bar' },
        { id: 'lungenautomat', label: 'Lungenautomat' },
      ],
      maske: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'dichtheit', label: 'Dichtheit' },
        { id: 'ausatemventil', label: 'Ausatemventil' },
        { id: 'sauberkeit', label: 'Sauberkeit' },
      ],
      flasche: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'fuelldruck', label: 'Fülldruck', unit: 'bar' },
        { id: 'ventil', label: 'Ventil' },
      ],
    },
  },
  {
    id: 'jahr',
    name: 'Jahresprüfung',
    intervalMonths: 12,
    active: true,
    checks: {
      pressluftatmer: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'hochdruck', label: 'Hochdruck-Dichtheit', unit: 'bar' },
        { id: 'mitteldruck', label: 'Mitteldruck', unit: 'bar' },
        { id: 'warnsignal', label: 'Warnsignal', unit: 'bar' },
        { id: 'lungenautomat', label: 'Lungenautomat' },
        { id: 'bebaenderung', label: 'Bebänderung' },
      ],
      maske: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'dichtheit', label: 'Dichtheit', unit: 'mbar' },
        { id: 'ausatemventil', label: 'Ausatemventil' },
        { id: 'sprechmembran', label: 'Sprechmembran' },
        { id: 'sauberkeit', label: 'Sauberkeit' },
      ],
      flasche: [
        { id: 'sicht', label: 'Sichtprüfung' },
        { id: 'fuelldruck', label: 'Fülldruck', unit: 'bar' },
        { id: 'ventil', label: 'Ventil' },
        { id: 'gewinde', label: 'Gewinde' },
      ],
    },
  },
  {
    id: 'flaschendruck',
    name: 'Flaschen-Druckprüfung',
    intervalMonths: 60,
    active: true,
    checks: { flasche: [{ id: 'druckpruefung', label: 'Druckprüfung bestanden' }] },
  },
];

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isCalendarDay(day: unknown): day is string {
  if (typeof day !== 'string' || !DAY_RE.test(day)) return false;
  const date = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** `2026-12-22` → `22.12.2026`. */
export function formatDay(day?: string): string {
  const match = DAY_RE.exec(day ?? '');
  return match ? `${match[3]}.${match[2]}.${match[1]}` : (day ?? '');
}

/** Calendar day of a moment in the given (default: local) time zone. */
export function calendarDay(date: Date, timeZone?: string): string {
  // The Swedish locale formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('sv-SE', { timeZone }).format(date);
}

/** Adds months to a day; the 31st becomes the last day of a shorter month. */
export function addMonths(day: string, months: number): string {
  const [year, month, dayOfMonth] = day.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(dayOfMonth, lastDay));
  return target.toISOString().slice(0, 10);
}

function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function formatValue(value: number, unit?: string): string {
  const text = String(value).replace('.', ',');
  return unit ? `${text} ${unit}` : text;
}

export function checkPointsFor(
  type: InspectionType | undefined,
  typ: AtemschutzGeraetTyp,
): CheckPoint[] {
  return type?.checks[typ] ?? [];
}

export function emptyInspectedDevice(
  geraet: AtemschutzGeraet,
  type: InspectionType,
): DeviceDraft {
  return {
    geraetId: geraet.id as string,
    typ: geraet.typ,
    label: geraetLabel(geraet),
    points: checkPointsFor(type, geraet.typ).map((point) => ({ ...point })),
  };
}

export function setOpenPointsOk(device: DeviceDraft): DeviceDraft {
  return {
    ...device,
    points: device.points.map((p) => (p.result ? p : { ...p, result: 'ok' as const })),
  };
}

export function deviceResult(device: Pick<DeviceDraft, 'points'>): 'open' | 'defect' | 'ok' {
  if (device.points.some((p) => p.result === 'defect')) return 'defect';
  return device.points.some((p) => !p.result) ? 'open' : 'ok';
}

/** Error keys of the header fields; `today` is the latest allowed day. */
export function validateInspectionInput(input: InspectionInput, today: string): string[] {
  const errors: string[] = [];
  if (!input.inspectorName?.trim()) errors.push('inspectorMissing');
  const devices = Array.isArray(input.devices) ? input.devices : [];
  if (devices.length === 0) errors.push('devicesMissing');
  if (devices.length > INSPECTION_MAX_DEVICES) errors.push('tooManyDevices');
  if (new Set(devices.map((d) => d.geraetId)).size !== devices.length) {
    errors.push('deviceDuplicate');
  }
  if (!isCalendarDay(input.date)) errors.push('dateInvalid');
  else if (input.date > today) errors.push('dateInFuture');
  return errors;
}

export interface InspectionActor {
  userId: string;
  userName: string;
  now: string;
}

export interface BuildInspectionContext {
  id: string;
  groupId: string;
  type: InspectionType;
  geraete: Map<string, AtemschutzGeraet>;
  actor: InspectionActor;
  /** The stored document when editing; its snapshots win over today's master data. */
  previous?: Inspection;
}

/** Throws an `Error` whose message is an error key. */
export function buildInspection(
  input: InspectionInput,
  { id, groupId, type, geraete, actor, previous }: BuildInspectionContext,
): Inspection {
  const devices = input.devices.map((deviceInput): InspectedDevice => {
    const before = previous?.devices.find((d) => d.geraetId === deviceInput.geraetId);
    const geraet = geraete.get(deviceInput.geraetId);
    if (!before && !geraet) throw new Error('geraetNotFound');
    const typ = before?.typ ?? (geraet as AtemschutzGeraet).typ;
    const checks: CheckPoint[] = before
      ? before.points.map(({ id: pointId, label, unit }) => ({
          id: pointId,
          label,
          ...(unit ? { unit } : {}),
        }))
      : checkPointsFor(type, typ);
    if (checks.length === 0) throw new Error('deviceTypeNotCovered');

    const points = checks.map((check): InspectedPoint => {
      const entry = deviceInput.points?.find((p) => p.id === check.id);
      if (!entry?.result || !POINT_RESULTS.includes(entry.result)) {
        throw new Error('pointsIncomplete');
      }
      const hasValue = check.unit && typeof entry.value === 'number' && Number.isFinite(entry.value);
      return { ...check, result: entry.result, ...(hasValue ? { value: entry.value } : {}) };
    });
    // Only "not applicable" would let an uninspected device count as passed.
    if (points.every((p) => p.result === 'na')) throw new Error('nothingInspected');

    const remark = deviceInput.remark?.trim();
    const images = sanitizeInspectionImages(deviceInput.images, groupId, id);
    return {
      geraetId: deviceInput.geraetId,
      typ,
      label: before?.label ?? geraetLabel(geraet as AtemschutzGeraet),
      points,
      passed: points.every((p) => p.result !== 'defect'),
      ...(remark ? { remark } : {}),
      ...(images.length > 0 ? { images } : {}),
      ...(before?.mangelId ? { mangelId: before.mangelId } : {}),
    };
  });

  const remark = input.remark?.trim();
  const images = sanitizeInspectionImages(input.images, groupId, id);
  return {
    typeId: previous?.typeId ?? type.id,
    typeName: previous?.typeName ?? type.name,
    date: input.date,
    inspectorName: input.inspectorName.trim(),
    ...(remark ? { remark } : {}),
    ...(images.length > 0 ? { images } : {}),
    devices,
    passed: devices.every((d) => d.passed),
    deleted: false,
    createdAt: previous?.createdAt ?? actor.now,
    createdBy: previous?.createdBy ?? actor.userId,
    createdByName: previous?.createdByName ?? actor.userName,
    updatedAt: actor.now,
    updatedBy: actor.userId,
  };
}

/** "Dichtheit (12,5 mbar), Ventil – remark" */
export function defectSummary(device: InspectedDevice): string {
  const points = device.points
    .filter((p) => p.result === 'defect')
    .map((p) => (p.value != null ? `${p.label} (${formatValue(p.value, p.unit)})` : p.label))
    .join(', ');
  return [points, device.remark].filter(Boolean).join(' – ');
}

/** Text of the defect created from a failed device. */
export function defectDescription(
  inspection: Pick<Inspection, 'typeName' | 'date'>,
  device: InspectedDevice,
): string {
  return `${inspection.typeName} ${formatDay(inspection.date)}: ${defectSummary(device)}`;
}

export type DueStatus = 'defect' | 'overdue' | 'due' | 'never' | 'ok';

export const DUE_STATUSES: DueStatus[] = ['defect', 'overdue', 'due', 'never', 'ok'];

export interface DueRow {
  geraet: AtemschutzGeraet;
  type: InspectionType;
  status: DueStatus;
  lastDate?: string;
  lastPassed?: string;
  nextDue?: string;
}

/** Days before the due date from which a device is listed as due. */
function leadDays(intervalMonths: number): number {
  return intervalMonths <= 1 ? 7 : 30;
}

/**
 * One row per active device and recurring inspection type.
 *
 * The interval runs from the last **passed** inspection, and a device whose
 * latest inspection failed stays open until it passes again.
 */
export function computeDueRows(
  geraete: AtemschutzGeraet[],
  types: InspectionType[],
  inspections: Inspection[],
  today: string,
): DueRow[] {
  const history = new Map<string, { date: string; passed: boolean }[]>();
  const sorted = inspections
    .filter((i) => !i.deleted)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  for (const inspection of sorted) {
    for (const device of inspection.devices) {
      const key = `${inspection.typeId}/${device.geraetId}`;
      const list = history.get(key) ?? [];
      list.push({ date: inspection.date, passed: device.passed });
      history.set(key, list);
    }
  }

  const rows: DueRow[] = [];
  for (const type of types) {
    const interval = type.intervalMonths;
    if (!type.active || !interval) continue;
    for (const geraet of geraete) {
      if (geraet.active === false || checkPointsFor(type, geraet.typ).length === 0) continue;
      const list = history.get(`${type.id}/${geraet.id}`) ?? [];
      const last = list.at(-1);
      const lastPassed = list.filter((entry) => entry.passed).at(-1)?.date;
      const nextDue = lastPassed ? addMonths(lastPassed, interval) : undefined;
      let status: DueStatus = 'ok';
      if (!last) status = 'never';
      else if (!last.passed) status = 'defect';
      else if (nextDue && nextDue < today) status = 'overdue';
      else if (nextDue && nextDue <= addDays(today, leadDays(interval))) status = 'due';
      rows.push({
        geraet,
        type,
        status,
        ...(last ? { lastDate: last.date } : {}),
        ...(lastPassed ? { lastPassed } : {}),
        ...(nextDue ? { nextDue } : {}),
      });
    }
  }

  return rows.sort(
    (a, b) =>
      DUE_STATUSES.indexOf(a.status) - DUE_STATUSES.indexOf(b.status) ||
      (a.nextDue ?? '').localeCompare(b.nextDue ?? '') ||
      geraetLabel(a.geraet).localeCompare(geraetLabel(b.geraet), 'de', { numeric: true }),
  );
}

/** Cleans the configuration sent by the client; throws an error key. */
export function sanitizeInspectionTypes(raw: unknown): InspectionType[] {
  if (!Array.isArray(raw) || raw.length > 30) throw new Error('saveFailed');
  const ids = new Set<string>();
  return raw.map((entry: InspectionType) => {
    const id = String(entry?.id ?? '').trim();
    const name = String(entry?.name ?? '').trim();
    if (!name || !id) throw new Error('typeNameMissing');
    if (ids.has(id)) throw new Error('typeDuplicate');
    ids.add(id);

    const interval = entry.intervalMonths;
    if (interval != null && !(Number.isInteger(interval) && interval >= 1 && interval <= 240)) {
      throw new Error('intervalInvalid');
    }

    const checks: InspectionType['checks'] = {};
    for (const typ of ATEMSCHUTZ_GERAET_TYPEN) {
      const list = entry.checks?.[typ];
      if (!Array.isArray(list)) continue;
      const pointIds = new Set<string>();
      const points = list.slice(0, 50).flatMap((point): CheckPoint[] => {
        const pointId = String(point?.id ?? '').trim();
        const label = String(point?.label ?? '').trim();
        const unit = String(point?.unit ?? '').trim();
        if (!pointId || !label || pointIds.has(pointId)) return [];
        pointIds.add(pointId);
        return [{ id: pointId, label, ...(unit ? { unit } : {}) }];
      });
      if (points.length > 0) checks[typ] = points;
    }
    if (Object.keys(checks).length === 0) throw new Error('typeWithoutPoints');

    return {
      id,
      name,
      ...(interval != null ? { intervalMonths: interval } : {}),
      active: entry.active !== false,
      checks,
    };
  });
}

function inspectionImageFolder(groupId: string, inspectionId: string): string {
  return `groups/${groupId}/${INSPECTION_COLLECTION_ID}/${inspectionId}`;
}

export function inspectionImagePath(
  groupId: string,
  inspectionId: string,
  fileName: string,
): string {
  return `${inspectionImageFolder(groupId, inspectionId)}/${sanitizeMangelFileName(fileName)}`;
}

/**
 * Keeps only paths inside the folder of this inspection. The list comes from
 * the browser, and the server later signs whatever the document contains.
 */
export function sanitizeInspectionImages(
  images: unknown,
  groupId: string,
  inspectionId: string,
): string[] {
  if (!Array.isArray(images)) return [];
  const prefix = `${inspectionImageFolder(groupId, inspectionId)}/`;
  const valid = images.filter((entry): entry is string => {
    if (typeof entry !== 'string' || !entry.startsWith(prefix)) return false;
    const name = entry.slice(prefix.length);
    return !!name && !name.includes('/') && name !== '.' && name !== '..';
  });
  return [...new Set(valid)].slice(0, INSPECTION_MAX_IMAGES);
}

/** Every photo of an inspection, its own and those of the devices. */
export function allInspectionImages(
  inspection: Pick<Inspection, 'images' | 'devices'>,
): string[] {
  return [...(inspection.images ?? []), ...inspection.devices.flatMap((d) => d.images ?? [])];
}
