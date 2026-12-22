/**
 * Recurring inspections of breathing apparatus — types and pure logic.
 *
 * An inspection is started, filled by several people at the same time and then
 * closed. It covers several devices (apparatus, mask, cylinders) and is a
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
  /**
   * Comma separated words, compared with material and name of the device:
   * steel and composite cylinders are one device type with different periods.
   * `only` keeps the devices with one of the words, `except` drops them.
   */
  only?: string;
  except?: string;
  /** A device type is covered when it has at least one check point. */
  checks: Partial<Record<AtemschutzGeraetTyp, CheckPoint[]>>;
  /**
   * Device types that may be inspected along with the others but never become
   * due, e.g. masks in the monthly inspection.
   */
  optional?: AtemschutzGeraetTyp[];
}

export interface InspectedPoint extends CheckPoint {
  /** Missing while nobody has rated the point. */
  result?: PointResult;
  value?: number;
}

export interface InspectedDevice {
  geraetId: string;
  typ: AtemschutzGeraetTyp;
  label: string;
  points: InspectedPoint[];
  passed: boolean;
  /** Everyone who rated a point of this device. */
  inspectorNames?: string[];
  remark?: string;
  images?: string[];
  /** Defect created from this result (`groups/{groupId}/mangel`). */
  mangelId?: string;
}

export type InspectionStatus = 'open' | 'closed';

export interface Inspection {
  id?: string;
  /** Only a closed inspection is a proof. Missing: closed. */
  status?: InspectionStatus;
  /** Counts the changes; tells a client whether a snapshot contains its own. */
  revision?: number;
  typeId: string;
  typeName: string;
  /** Calendar day `YYYY-MM-DD`, without a time zone. */
  date: string;
  /** Only in inspections without `inspectorNames` at the devices. */
  inspectorName?: string;
  remark?: string;
  images?: string[];
  devices: InspectedDevice[];
  passed: boolean;
  closedAt?: string;
  closedBy?: string;
  closedByName?: string;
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

/**
 * One step of the work on an open inspection. Small steps instead of the whole
 * document: the server applies each to the current state, so two people never
 * overwrite each other. `null` clears a rating or a value.
 */
export type InspectionChange =
  | { kind: 'addDevice'; geraetId: string }
  | { kind: 'removeDevice'; geraetId: string }
  | {
      kind: 'rate';
      geraetId: string;
      pointId: string;
      result: PointResult | null;
      inspectorName: string;
    }
  | {
      kind: 'value';
      geraetId: string;
      pointId: string;
      value: number | null;
      inspectorName: string;
    }
  | { kind: 'rateOpenOk'; geraetId: string; inspectorName: string }
  /** Without `geraetId`: remark or photo of the inspection itself. */
  | { kind: 'remark'; geraetId?: string; remark: string }
  | { kind: 'addImage'; geraetId?: string; path: string }
  | { kind: 'removeImage'; geraetId?: string; path: string }
  | { kind: 'date'; date: string };

// Normal and positive pressure masks are one device type: the inspector marks
// the point of the other variant as not applicable.
const LUNG_DEMAND_VALVE_POINTS: CheckPoint[] = [
  {
    id: 'la-dicht',
    label: 'Lungenautomat dicht: Änderung in 1 min bei 10 mbar (max. 1)',
    unit: 'mbar',
  },
  {
    id: 'la-oeffnung',
    label: 'Lungenautomat Normaldruck: Unterdruck beim Öffnen (0,5–3,5)',
    unit: 'mbar',
  },
  {
    id: 'la-statisch',
    label: 'Lungenautomat Überdruck: statischer Druck (1,0–3,9)',
    unit: 'mbar',
  },
];

const MASK_POINTS: CheckPoint[] = [
  { id: 'sicht', label: 'Sichtprüfung (Maskenkörper, Scheibe, Ventile, Sprechmembran)' },
  { id: 'dichtheit', label: 'Dichtheit: Änderung in 1 min bei 10 mbar Unterdruck (max. 1)', unit: 'mbar' },
  {
    id: 'ausatemventil',
    label: 'Überdruckmaske: Öffnungsdruck Ausatemventil (4,2–6)',
    unit: 'mbar',
  },
  { id: 'anschluss', label: 'Anschlussstück' },
];

const CYLINDER_POINTS: CheckPoint[] = [
  { id: 'sicht', label: 'Sichtprüfung' },
  {
    id: 'fuelldruck',
    label: 'Fülldruck (300-bar-Flasche mind. 270, 200-bar-Flasche mind. 180)',
    unit: 'bar',
  },
];

/**
 * Starting point for a group without its own configuration. Intervals and
 * limits follow the service regulation 3.3.2 (01/24) of the fire service
 * association of Lower Austria; the manufacturer's manual takes precedence.
 * Sources and open questions: docs/atemschutz-pruefungen.md.
 */
export const DEFAULT_INSPECTION_TYPES: InspectionType[] = [
  {
    id: 'monat',
    name: 'Monatsprüfung',
    intervalMonths: 1,
    active: true,
    checks: {
      pressluftatmer: [
        { id: 'sicht', label: 'Sichtprüfung (O-Ring, Tragevorrichtung, Lungenautomat)' },
        { id: 'hochdruck', label: 'Hochdruck-Dichtheit: Abfall in 1 min (max. 10)', unit: 'bar' },
        { id: 'warnsignal', label: 'Warnsignal (50–60)', unit: 'bar' },
      ],
      maske: MASK_POINTS,
      flasche: CYLINDER_POINTS,
    },
    optional: ['maske'],
  },
  {
    id: 'gebrauch',
    name: 'Prüfung nach Gebrauch',
    active: true,
    checks: {
      pressluftatmer: [
        { id: 'sauberkeit', label: 'Gereinigt, desinfiziert, getrocknet' },
        { id: 'sicht', label: 'Sichtprüfung (O-Ring, Tragevorrichtung)' },
        { id: 'hochdruck', label: 'Hochdruck-Dichtheit: Abfall in 1 min (max. 10)', unit: 'bar' },
        { id: 'warnsignal', label: 'Warnsignal (50–60)', unit: 'bar' },
        ...LUNG_DEMAND_VALVE_POINTS,
      ],
      maske: [{ id: 'sauberkeit', label: 'Gereinigt, desinfiziert, getrocknet' }, ...MASK_POINTS],
      flasche: CYLINDER_POINTS,
    },
  },
  {
    id: 'jahr',
    name: 'Jahresprüfung',
    intervalMonths: 12,
    active: true,
    checks: {
      pressluftatmer: [
        { id: 'sicht', label: 'Sichtprüfung (O-Ring, Tragevorrichtung, Lungenautomat)' },
        { id: 'hochdruck', label: 'Hochdruck-Dichtheit: Abfall in 1 min (max. 10)', unit: 'bar' },
        { id: 'warnsignal', label: 'Warnsignal (50–60)', unit: 'bar' },
        { id: 'mitteldruck', label: 'Mitteldruck (laut Hersteller)', unit: 'bar' },
        ...LUNG_DEMAND_VALVE_POINTS,
        { id: 'dynamisch', label: 'Dynamische Funktionsprüfung am Prüfgerät' },
      ],
      maske: MASK_POINTS,
      flasche: CYLINDER_POINTS,
    },
    optional: ['flasche'],
  },
  {
    id: 'oring-hochdruck',
    name: 'O-Ring Hochdruckanschluss tauschen',
    intervalMonths: 24,
    active: true,
    checks: { pressluftatmer: [{ id: 'oring', label: 'O-Ring im Hochdruckanschluss getauscht' }] },
  },
  {
    id: 'teiletausch',
    name: 'Teiletausch Maske und Lungenautomat',
    intervalMonths: 60,
    active: true,
    checks: {
      pressluftatmer: [
        { id: 'membran', label: 'Membran des Lungenautomaten getauscht' },
        { id: 'oring', label: 'O-Ring am Lungenautomaten getauscht (falls vorhanden)' },
      ],
      maske: [
        { id: 'ventilscheibe', label: 'Ausatemventilscheibe getauscht' },
        { id: 'sprechmembran', label: 'Sprechmembran samt O-Ring getauscht' },
        { id: 'oring', label: 'O-Ring am Anschlussstück getauscht (falls vorhanden)' },
      ],
    },
  },
  {
    id: 'grundueberholung',
    name: 'Grundüberholung Pressluftatmer',
    intervalMonths: 120,
    active: true,
    checks: {
      pressluftatmer: [
        { id: 'geraet', label: 'Druckminderer grundüberholt' },
        { id: 'lungenautomat', label: 'Lungenautomat grundüberholt' },
      ],
    },
  },
  {
    // Everything that is not known to be steel gets the shorter interval, so a
    // cylinder without a material never waits ten years by accident.
    id: 'flaschendruck',
    name: 'Druckprüfung Composite-Flaschen',
    intervalMonths: 60,
    except: 'Stahl',
    active: true,
    checks: { flasche: [{ id: 'druckpruefung', label: 'Druckprüfung bestanden' }] },
  },
  {
    id: 'flaschendruck-stahl',
    name: 'Druckprüfung Stahlflaschen',
    intervalMonths: 120,
    only: 'Stahl',
    active: true,
    checks: { flasche: [{ id: 'druckpruefung', label: 'Druckprüfung bestanden' }] },
  },
  {
    id: 'ventilservice',
    name: 'Ventilservice Flaschen',
    intervalMonths: 120,
    active: true,
    checks: { flasche: [{ id: 'spindel', label: 'Ober- und Unterspindel getauscht' }] },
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

function matchesWords(geraet: MatchableDevice, words: string): boolean {
  const text = `${geraet.material ?? ''} ${geraet.bezeichnung}`.toLowerCase();
  return words
    .toLowerCase()
    .split(',')
    .map((word) => word.trim())
    .some((word) => word !== '' && text.includes(word));
}

type MatchableDevice = Pick<AtemschutzGeraet, 'typ' | 'bezeichnung' | 'material'>;

/** Check points of a device; empty when the inspection type does not cover it. */
export function checkPointsFor(
  type: InspectionType | undefined,
  geraet: MatchableDevice,
): CheckPoint[] {
  if (!type) return [];
  if (type.only && !matchesWords(geraet, type.only)) return [];
  if (type.except && matchesWords(geraet, type.except)) return [];
  return type.checks[geraet.typ] ?? [];
}

/** Whether the inspection has to be done on the device, not only may be. */
export function isRequired(type: InspectionType, geraet: MatchableDevice): boolean {
  return checkPointsFor(type, geraet).length > 0 && !type.optional?.includes(geraet.typ);
}

export function emptyInspectedDevice(
  geraet: AtemschutzGeraet,
  type: InspectionType,
): InspectedDevice {
  return {
    geraetId: geraet.id as string,
    typ: geraet.typ,
    label: geraetLabel(geraet),
    points: checkPointsFor(type, geraet).map((point) => ({ ...point })),
    passed: false,
  };
}

export function deviceResult(device: Pick<InspectedDevice, 'points'>): 'open' | 'defect' | 'ok' {
  if (device.points.some((p) => p.result === 'defect')) return 'defect';
  return device.points.some((p) => !p.result) ? 'open' : 'ok';
}

/** Every point is rated, whatever the result. */
export function isRated(device: Pick<InspectedDevice, 'points'>): boolean {
  return device.points.every((p) => p.result);
}

export function isOpen(inspection: Pick<Inspection, 'status'>): boolean {
  return inspection.status === 'open';
}

export function deviceInspectors(
  inspection: Pick<Inspection, 'inspectorName'>,
  device: Pick<InspectedDevice, 'inspectorNames'>,
): string[] {
  return device.inspectorNames ?? (inspection.inspectorName ? [inspection.inspectorName] : []);
}

/** Everyone who took part, each name once. */
export function inspectorsOf(inspection: Pick<Inspection, 'inspectorName' | 'devices'>): string[] {
  return [...new Set(inspection.devices.flatMap((d) => deviceInspectors(inspection, d)))];
}

export interface InspectionActor {
  userId: string;
  userName: string;
  now: string;
}

export function startInspection(
  type: InspectionType,
  date: string,
  actor: InspectionActor,
): Inspection {
  return {
    status: 'open',
    revision: 0,
    typeId: type.id,
    typeName: type.name,
    date,
    devices: [],
    passed: false,
    deleted: false,
    createdAt: actor.now,
    createdBy: actor.userId,
    createdByName: actor.userName,
    updatedAt: actor.now,
    updatedBy: actor.userId,
  };
}

const MAX_REMARK_LENGTH = 2000;
const MAX_NAME_LENGTH = 200;

export interface ChangeContext {
  groupId: string;
  id: string;
  /** Needed for `addDevice` only. */
  type?: InspectionType;
  geraet?: AtemschutzGeraet;
}

/**
 * Applies one change and returns the new state; throws an error key. Used by
 * the server inside its transaction and by the client to show a change before
 * the server has answered.
 */
export function applyInspectionChange(
  inspection: Inspection,
  change: InspectionChange,
  { groupId, id, type, geraet }: ChangeContext,
): Inspection {
  const patchDevice = (
    geraetId: string,
    patch: (device: InspectedDevice) => InspectedDevice,
  ): Inspection => {
    if (!inspection.devices.some((d) => d.geraetId === geraetId)) throw new Error('deviceGone');
    return {
      ...inspection,
      devices: inspection.devices.map((d) => (d.geraetId === geraetId ? patch(d) : d)),
    };
  };
  const patchPoints = (
    geraetId: string,
    rawName: string,
    patch: (point: InspectedPoint) => InspectedPoint,
    /** Taking back a rating does not make somebody an inspector. */
    clearing = false,
  ): Inspection => {
    const name = String(rawName ?? '')
      .trim()
      .slice(0, MAX_NAME_LENGTH);
    if (!name) throw new Error('inspectorMissing');
    return patchDevice(geraetId, (device) => {
      const { inspectorNames, ...rest } = device;
      const points = device.points.map(patch);
      const touched = points.some((p) => p.result || p.value != null);
      const names = [...new Set([...(inspectorNames ?? []), ...(clearing ? [] : [name])])];
      return {
        ...rest,
        points,
        passed: deviceResult({ points }) === 'ok',
        ...(touched ? { inspectorNames: names } : {}),
      };
    });
  };
  /** Changes remark or photos of a device or of the inspection itself. */
  const patchNotes = (
    geraetId: string | undefined,
    patch: <T extends { remark?: string; images?: string[] }>(target: T) => T,
  ): Inspection => (geraetId ? patchDevice(geraetId, patch) : patch(inspection));

  switch (change.kind) {
    case 'addDevice': {
      // Two people scanned the same device: the first one wins.
      if (inspection.devices.some((d) => d.geraetId === change.geraetId)) return inspection;
      if (inspection.devices.length >= INSPECTION_MAX_DEVICES) throw new Error('tooManyDevices');
      if (!type) throw new Error('typeMissing');
      if (!geraet || geraet.id !== change.geraetId) throw new Error('geraetNotFound');
      const device = emptyInspectedDevice(geraet, type);
      if (device.points.length === 0) throw new Error('deviceTypeNotCovered');
      // Latest device first: it is the one in the inspector's hands.
      return { ...inspection, devices: [device, ...inspection.devices] };
    }
    case 'removeDevice':
      return {
        ...inspection,
        devices: inspection.devices.filter((d) => d.geraetId !== change.geraetId),
      };
    case 'rate': {
      const { result } = change;
      if (result !== null && !POINT_RESULTS.includes(result)) throw new Error('saveFailed');
      return patchPoints(change.geraetId, change.inspectorName, (point) => {
        if (point.id !== change.pointId) return point;
        const { result: _old, ...rest } = point;
        return result ? { ...rest, result } : rest;
      }, result === null);
    }
    case 'value': {
      const { value } = change;
      if (value !== null && !Number.isFinite(value)) throw new Error('saveFailed');
      return patchPoints(change.geraetId, change.inspectorName, (point) => {
        if (point.id !== change.pointId || !point.unit) return point;
        const { value: _old, ...rest } = point;
        return value === null ? rest : { ...rest, value };
      }, value === null);
    }
    case 'rateOpenOk':
      return patchPoints(change.geraetId, change.inspectorName, (point) =>
        point.result ? point : { ...point, result: 'ok' },
      );
    case 'remark': {
      const text = String(change.remark ?? '')
        .trim()
        .slice(0, MAX_REMARK_LENGTH);
      return patchNotes(change.geraetId, (target) => {
        const next = { ...target };
        delete next.remark;
        if (text) next.remark = text;
        return next;
      });
    }
    case 'addImage':
      return patchNotes(change.geraetId, (target) => {
        const images = target.images ?? [];
        if (images.length >= INSPECTION_MAX_IMAGES) throw new Error('tooManyImages');
        const next = sanitizeInspectionImages([...images, change.path], groupId, id);
        if (!next.includes(change.path)) throw new Error('saveFailed');
        return { ...target, images: next };
      });
    case 'removeImage':
      return patchNotes(change.geraetId, (target) => ({
        ...target,
        images: (target.images ?? []).filter((path) => path !== change.path),
      }));
    case 'date':
      if (!isCalendarDay(change.date)) throw new Error('dateInvalid');
      return { ...inspection, date: change.date };
    default:
      throw new Error('saveFailed');
  }
}

/** Why the inspection cannot be closed yet; `today` is the latest allowed day. */
export function closingError(inspection: Inspection, today: string): string | undefined {
  if (inspection.devices.length === 0) return 'devicesMissing';
  if (!isCalendarDay(inspection.date)) return 'dateInvalid';
  if (inspection.date > today) return 'dateInFuture';
  if (!inspection.devices.every(isRated)) return 'pointsIncomplete';
  // Only "not applicable" would let an uninspected device count as passed.
  if (inspection.devices.some((d) => d.points.every((p) => p.result === 'na'))) {
    return 'nothingInspected';
  }
  return undefined;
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
    .filter((i) => !i.deleted && !isOpen(i))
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
      if (geraet.active === false || !isRequired(type, geraet)) continue;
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

    const optional = Array.isArray(entry.optional)
      ? ATEMSCHUTZ_GERAET_TYPEN.filter((typ) => checks[typ] && entry.optional?.includes(typ))
      : [];
    const only = String(entry.only ?? '').trim();
    const except = String(entry.except ?? '').trim();

    return {
      id,
      name,
      ...(interval != null ? { intervalMonths: interval } : {}),
      active: entry.active !== false,
      ...(only ? { only } : {}),
      ...(except ? { except } : {}),
      checks,
      ...(optional.length > 0 ? { optional } : {}),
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
