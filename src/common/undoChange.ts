import { isStreetRoutingItem } from './connectionGeometry';

/**
 * Pure logic of the undo button: which fields a write changed, whether the
 * element has been changed by somebody else since, and what has to be written
 * to take the change back. Background: docs/audit-log-und-wiederherstellen.md.
 */

export type DocData = Record<string, unknown>;

export type UndoKind = 'create' | 'update' | 'move' | 'rotate' | 'delete';

/** One document of an undo step. Raw document data, never audit values. */
export interface UndoChange {
  collection: string;
  id: string;
  type: string;
  name: string;
  /** Full document before the write; missing if the write created it. */
  before?: DocData;
  /** Full document after the write, kept in line with derived writes. */
  after: DocData;
  /** Fields the user's write changed, fixed when it was recorded. */
  changed: string[];
}

/** Written along with every change, says nothing about the content. */
const BOOKKEEPING_FIELDS = new Set([
  'id',
  'original',
  'eventHandlers',
  'updatedAt',
  'updatedBy',
]);

/**
 * Computed from the points of a hose line or line by `ensureConnectionDerived`,
 * at any later time and also by other devices.
 */
const CONNECTION_DERIVED_FIELDS = [
  'routedPositions',
  'routedFor',
  'routingFailed',
  'distance',
  'elevationProfile',
  'elevationFor',
  'elevationFailed',
  'elevationSource',
  'elevationLevel',
  'elevationSpacing',
];

/** Changes that make routing or the elevation profile outdated. */
const CONNECTION_INPUT_FIELDS = new Set([
  'positions',
  'lat',
  'lng',
  'destLat',
  'destLng',
  'streetRouting',
  'routingProfile',
  'foerderung',
  'versorgungsart',
  'dimension',
]);

function derivedFields(type: string): string[] {
  return isStreetRoutingItem(type) ? CONNECTION_DERIVED_FIELDS : [];
}

/** Forms and element classes turn a missing field into '' and back. */
function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

/** Deep comparison, independent of the key order (Firestore sorts maps). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (isEmpty(a) && isEmpty(b)) return true;
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if ('isEqual' in a && typeof a.isEqual === 'function') {
    return a.isEqual(b) === true;
  }
  const left = a as DocData;
  const right = b as DocData;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every(
    (key) => sameValue(left[key], right[key])
  );
}

function sameField(key: string, a: DocData, b: DocData): boolean {
  // Not deleted is stored as `false` or not at all.
  if (key === 'deleted') return (a[key] === true) === (b[key] === true);
  return sameValue(a[key], b[key]);
}

export function differingFields(
  a: DocData,
  b: DocData,
  ignore: string[] = []
): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (key) =>
      !BOOKKEEPING_FIELDS.has(key) &&
      !ignore.includes(key) &&
      !sameField(key, a, b)
  );
}

/** `undefined` if the write changed nothing worth undoing. */
export function createUndoChange(
  change: Omit<UndoChange, 'changed'>
): UndoChange | undefined {
  if (!change.before) return { ...change, changed: [] };
  const changed = differingFields(
    change.before,
    change.after,
    derivedFields(change.type)
  );
  return changed.length > 0 ? { ...change, changed } : undefined;
}

/**
 * Has the element been changed since, by another device or in a way that is not
 * on the undo stack? Compares the whole element and not only the fields of the
 * step: somebody who has worked on it since has relied on what they saw.
 */
export function changedSince(change: UndoChange, current: DocData): boolean {
  return (
    differingFields(change.after, current, derivedFields(change.type)).length > 0
  );
}

export interface UndoPatch {
  set: DocData;
  /** Fields the document did not have before. */
  remove: string[];
}

/** Only the fields that have to change, so that nothing else is overwritten. */
export function undoPatch(change: UndoChange, current: DocData): UndoPatch {
  if (!change.before) return { set: { deleted: true }, remove: [] };
  const { before } = change;
  // The stored route and profile belong to the previous points. Taking them
  // back along saves the lookup, which would not work offline.
  const derived = change.changed.some((key) => CONNECTION_INPUT_FIELDS.has(key))
    ? derivedFields(change.type).filter((key) => !sameField(key, before, current))
    : [];
  const patch: UndoPatch = { set: {}, remove: [] };
  for (const key of [...change.changed, ...derived]) {
    if (key === 'deleted') patch.set.deleted = before.deleted === true;
    else if (before[key] === undefined) patch.remove.push(key);
    else patch.set[key] = before[key];
  }
  return patch;
}

/** The document after an undo, for the audit log and follow-up work. */
export function applyUndoPatch(current: DocData, patch: UndoPatch): DocData {
  const result = { ...current, ...patch.set };
  for (const key of patch.remove) delete result[key];
  return result;
}
