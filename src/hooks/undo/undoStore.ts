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
  /**
   * Settles once the action has written everything that belongs to it. Until
   * then an undo would take back only half of it, so `useUndo` waits.
   */
  pending?: Promise<unknown>;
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
  /** See `UndoStep.pending`. Must always settle, also after an error. */
  pending?: Promise<unknown>;
}

function undoableChanges(changes: UndoInput['changes']): UndoChange[] {
  return changes
    .filter(
      (c) =>
        !!c.id &&
        UNDOABLE_COLLECTIONS.has(c.collection) &&
        !RECORD_TYPES.has(c.type)
    )
    .map(createUndoChange)
    .filter((c): c is UndoChange => c !== undefined);
}

/**
 * Records a step. **Call it right after issuing the write, never after waiting
 * for the server:** the order on the stack has to be the order of the actions.
 * What only becomes known later is added with `addToUndoStep`.
 *
 * @returns the id of the step, `undefined` if there is nothing to undo
 */
export function pushUndo({
  firecallId,
  user,
  kind,
  group,
  changes,
  pending,
}: UndoInput): number | undefined {
  if (!firecallId || firecallId === 'unknown' || !user) return undefined;
  const undoable = undoableChanges(changes);
  if (undoable.length === 0) return undefined;

  const key = stackKey(firecallId, user);
  const steps = stacks.get(key) ?? NO_STEPS;
  const existing = group ? steps.find((s) => s.group === group) : undefined;
  if (existing) {
    setStack(
      key,
      steps.map((s) =>
        s === existing
          ? {
              ...s,
              changes: [...s.changes, ...undoable],
              pending: pending ? Promise.all([s.pending, pending]) : s.pending,
            }
          : s
      )
    );
    return existing.id;
  }
  const id = nextId++;
  setStack(
    key,
    [...steps, { id, kind, group, changes: undoable, pending }].slice(
      -MAX_UNDO_STEPS
    )
  );
  return id;
}

/**
 * Adds writes that followed from an action to its step. Nothing happens if the
 * step is gone: on their own they would be half an action.
 */
export function addToUndoStep(
  firecallId: string,
  user: string | null | undefined,
  id: number,
  changes: UndoInput['changes']
) {
  const steps = getUndoSteps(firecallId, user);
  if (!user || !steps.some((s) => s.id === id)) return;
  const undoable = undoableChanges(changes);
  setStack(
    stackKey(firecallId, user),
    steps.map((s) =>
      s.id === id ? { ...s, changes: [...s.changes, ...undoable] } : s
    )
  );
}

/** Takes a step off the stack; `undefined` if it is no longer there. */
export function takeUndo(
  firecallId: string,
  user: string,
  id: number
): UndoStep | undefined {
  const steps = getUndoSteps(firecallId, user);
  const step = steps.find((s) => s.id === id);
  if (step) {
    setStack(
      stackKey(firecallId, user),
      steps.filter((s) => s !== step)
    );
  }
  return step;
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
