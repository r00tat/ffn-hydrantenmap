import {
  createUndoChange,
  type DocData,
  type UndoChange,
  type UndoKind,
} from '../../common/undoChange';

/**
 * The undo stack: in memory, per firecall and signed-in user, own writes of
 * this page session only. Deliberately not persisted — after a reload nobody
 * remembers what the last action was.
 */

export const MAX_UNDO_STEPS = 20;

export interface UndoStep {
  id: number;
  kind: UndoKind;
  /** Writes with the same group belong to one user action. */
  group?: string;
  changes: UndoChange[];
}

/**
 * Elements the undo button covers. Everything else the item hooks write lives
 * in other collections, and diary and business log entries are records: they
 * are corrected or deleted knowingly, not taken back in passing.
 */
const UNDOABLE_COLLECTIONS = new Set(['item', 'layer']);
const RECORD_TYPES = new Set(['diary', 'gb']);

const NO_STEPS: UndoStep[] = [];
const stacks = new Map<string, UndoStep[]>();
const listeners = new Set<() => void>();
let nextId = 1;

const stackKey = (firecallId: string, user: string) => `${firecallId}|${user}`;

function setStack(key: string, steps: UndoStep[]) {
  stacks.set(key, steps);
  listeners.forEach((listener) => listener());
}

export function subscribeUndo(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getUndoSteps(
  firecallId: string | undefined,
  user: string | null | undefined
): UndoStep[] {
  if (!firecallId || !user) return NO_STEPS;
  return stacks.get(stackKey(firecallId, user)) ?? NO_STEPS;
}

export function newUndoGroup(): string {
  return `group-${nextId++}`;
}

export interface UndoInput {
  firecallId: string | undefined;
  user: string | null | undefined;
  kind: UndoKind;
  group?: string;
  changes: Omit<UndoChange, 'changed'>[];
}

export function pushUndo({ firecallId, user, kind, group, changes }: UndoInput) {
  if (!firecallId || firecallId === 'unknown' || !user) return;
  const undoable = changes
    .filter(
      (c) =>
        !!c.id &&
        UNDOABLE_COLLECTIONS.has(c.collection) &&
        !RECORD_TYPES.has(c.type)
    )
    .map(createUndoChange)
    .filter((c): c is UndoChange => c !== undefined);
  if (undoable.length === 0) return;

  const key = stackKey(firecallId, user);
  const steps = stacks.get(key) ?? NO_STEPS;
  const existing = group ? steps.find((s) => s.group === group) : undefined;
  if (existing) {
    setStack(
      key,
      steps.map((s) =>
        s === existing ? { ...s, changes: [...s.changes, ...undoable] } : s
      )
    );
    return;
  }
  setStack(
    key,
    [...steps, { id: nextId++, kind, group, changes: undoable }].slice(
      -MAX_UNDO_STEPS
    )
  );
}

/** Takes the last step off the stack. */
export function takeUndo(
  firecallId: string,
  user: string
): UndoStep | undefined {
  const key = stackKey(firecallId, user);
  const steps = stacks.get(key) ?? NO_STEPS;
  const last = steps[steps.length - 1];
  if (last) setStack(key, steps.slice(0, -1));
  return last;
}

/** Puts a step back whose write failed, so the user can try again. */
export function putBackUndo(firecallId: string, user: string, step: UndoStep) {
  const key = stackKey(firecallId, user);
  setStack(
    key,
    [...(stacks.get(key) ?? NO_STEPS), step].slice(-MAX_UNDO_STEPS)
  );
}

/**
 * This device wrote computed values into an element. They are no step of their
 * own, and they must not look like a foreign change to the steps recorded
 * before. `update` touches only what was computed, so that a foreign change in
 * another field stays visible.
 */
export function noteDerivedWrite(
  firecallId: string,
  collection: string,
  id: string,
  update: (after: DocData) => DocData
) {
  for (const [key, steps] of stacks) {
    if (!key.startsWith(`${firecallId}|`)) continue;
    if (
      !steps.some((s) =>
        s.changes.some((c) => c.id === id && c.collection === collection)
      )
    ) {
      continue;
    }
    setStack(
      key,
      steps.map((s) => ({
        ...s,
        changes: s.changes.map((c) =>
          c.id === id && c.collection === collection
            ? { ...c, after: update(c.after) }
            : c
        ),
      }))
    );
  }
}

export function resetUndoForTests() {
  stacks.clear();
  listeners.clear();
}
