import type { AuditLogEntry } from '../components/firebase/firestore';
import { changedFields } from './auditAction';

/** Documents of a firecall the timeline can replay. */
export type TimelineCollection = 'item' | 'layer' | 'location';

export type TimelineDoc = Record<string, unknown> & { id: string };

export type TimelineAction =
  | 'create'
  | 'move'
  | 'update'
  | 'delete'
  | 'restore';

/** One step of the replay: changes of the same kind made in one go. */
export interface TimelineStep {
  /** First and last change of the step, epoch ms. */
  at: number;
  until: number;
  action: TimelineAction;
  elementType: string;
  ids: string[];
  /** Names of the elements, without duplicates and empty ones. */
  names: string[];
}

interface TimelineVersion {
  at: number;
  /** The same object for as long as the version applies, so React can skip it. */
  data: TimelineDoc;
}

export interface Timeline {
  elements: Record<TimelineCollection, TimelineVersion[][]>;
  steps: TimelineStep[];
}

export type TimelineSource = Record<TimelineCollection, TimelineDoc[]> & {
  auditLog: AuditLogEntry[];
};

/** Changes this close together are one action of the user, or one recording. */
const STEP_WINDOW_MS = 30_000;

const POSITION_FIELDS = new Set(['lat', 'lng', 'alt', 'datum']);

type Values = Record<string, unknown>;

interface Change {
  at: number;
  action: TimelineAction;
  elementType: string;
  id: string;
  name: string;
}

function parseTime(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

/** Some writers log the whole document, others only the changed fields. */
const isWhole = (values: Values | undefined): values is Values =>
  typeof values?.type === 'string';

/** The state before a change, from the state after it. */
function undoChange(after: Values, { previousValue, newValue }: AuditLogEntry): Values {
  if (isWhole(previousValue)) return previousValue;
  const before = { ...after };
  // A field that was empty before is missing in the log.
  for (const key of Object.keys(newValue ?? {})) {
    if (!(key in (previousValue ?? {})) && !isWhole(newValue)) delete before[key];
  }
  return { ...before, ...previousValue };
}

function actionOf(entry: AuditLogEntry): TimelineAction | undefined {
  if (entry.action !== 'update') return entry.action;
  const fields = changedFields(
    entry.previousValue,
    // A partial entry says nothing about the fields it leaves out.
    isWhole(entry.newValue) ? entry.newValue : { ...entry.previousValue, ...entry.newValue },
  );
  if (entry.previousValue && fields.length === 0) return undefined;
  return fields.length > 0 && fields.every((field) => POSITION_FIELDS.has(field))
    ? 'move'
    : 'update';
}

/**
 * Rebuilds the states of one element backwards from today's document. That is
 * the one state known for sure: elements are only ever marked as deleted, so
 * the document is still there, and a write missing in the log just shows up
 * as if it had always been so.
 */
function replayElement(
  doc: TimelineDoc,
  log: AuditLogEntry[],
  fallbackType: string,
): { versions: TimelineVersion[]; changes: Change[] } {
  const elementType = typeof doc.type === 'string' ? doc.type : fallbackType;
  const entries = [...log];
  const deletedAt = doc.deleted === true ? parseTime(doc.updatedAt) : undefined;
  if (deletedAt !== undefined && !entries.some((entry) => entry.action === 'delete')) {
    entries.push({
      timestamp: doc.updatedAt as string,
      user: '',
      action: 'delete',
      elementType,
      elementId: doc.id,
      elementName: String(doc.name ?? ''),
      previousValue: { deleted: false },
      newValue: { deleted: true },
    });
  }
  entries.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  const states: Values[] = new Array(entries.length);
  let before: Values = doc;
  for (let i = entries.length - 1; i >= 0; i--) {
    const { newValue } = entries[i];
    const after = i < entries.length - 1 && isWhole(newValue) ? newValue : before;
    states[i] = after;
    before = undoChange(after, entries[i]);
  }

  const describe = (at: number, action: TimelineAction, state: Values): Change => ({
    at,
    action,
    elementType,
    id: doc.id,
    name: [state.name || state.street, state.fw].filter(Boolean).join(' '),
  });
  const versions: TimelineVersion[] = [];
  const changes: Change[] = [];

  if (entries[0]?.action !== 'create') {
    // Nothing logged about where it came from, such as a recorded point.
    const first = parseTime(entries[0]?.timestamp);
    const created = parseTime(doc.created) ?? parseTime(doc.datum);
    const at = Math.min(created ?? -Infinity, first ?? Infinity);
    versions.push({ at, data: { ...before, id: doc.id } });
    if (at > -Infinity) changes.push(describe(at, 'create', before));
  }
  entries.forEach((entry, i) => {
    const at = parseTime(entry.timestamp);
    if (at === undefined) return;
    versions.push({ at, data: { ...states[i], id: doc.id } });
    const action = actionOf(entry);
    if (action) changes.push(describe(at, action, states[i]));
  });
  return { versions, changes };
}

function groupIntoSteps(changes: Change[]): TimelineStep[] {
  const steps: TimelineStep[] = [];
  for (const { at, action, elementType, id, name } of changes) {
    const last = steps.at(-1);
    const step =
      last &&
      last.action === action &&
      last.elementType === elementType &&
      at - last.at <= STEP_WINDOW_MS
        ? last
        : undefined;
    if (!step) {
      steps.push({ at, until: at, action, elementType, ids: [id], names: name ? [name] : [] });
      continue;
    }
    step.until = at;
    if (!step.ids.includes(id)) step.ids.push(id);
    if (name && !step.names.includes(name)) step.names.push(name);
  }
  return steps;
}

export function buildTimeline(source: TimelineSource): Timeline {
  const logById = new Map<string, AuditLogEntry[]>();
  for (const entry of source.auditLog) {
    const list = logById.get(entry.elementId);
    if (list) list.push(entry);
    else logById.set(entry.elementId, [entry]);
  }

  const changes: Change[] = [];
  const replay = (collection: TimelineCollection) =>
    source[collection].map((doc) => {
      const element = replayElement(doc, logById.get(doc.id) ?? [], collection);
      changes.push(...element.changes);
      return element.versions;
    });
  const elements = {
    item: replay('item'),
    layer: replay('layer'),
    location: replay('location'),
  };
  changes.sort((a, b) => a.at - b.at);
  return { elements, steps: groupIntoSteps(changes) };
}

/** The documents as they were at a time, deleted ones included. */
export function documentsAt(
  timeline: Timeline,
  collection: TimelineCollection,
  time: number,
): TimelineDoc[] {
  const documents: TimelineDoc[] = [];
  for (const versions of timeline.elements[collection]) {
    const version = versions.findLast(({ at }) => at <= time);
    if (version) documents.push(version.data);
  }
  return documents;
}
