'use client';

import { useCallback, useSyncExternalStore } from 'react';
import useFirebaseLogin from '../useFirebaseLogin';
import { useFirecallId } from '../useFirecall';
import { performUndo, type UndoOutcome } from './performUndo';
import {
  getUndoSteps,
  putBackUndo,
  subscribeUndo,
  takeUndo,
  type UndoStep,
} from './undoStore';

export interface UndoResult {
  step: UndoStep;
  outcome: UndoOutcome | 'failed';
}

/**
 * One undo after the other: a second press must compare with the state the
 * first one has written.
 */
let queue: Promise<unknown> = Promise.resolve();

/** The step whose own writes are being waited for. */
let waitingFor: number | undefined;

const lastStep = (firecallId: string, email: string) =>
  getUndoSteps(firecallId, email).at(-1);

/**
 * The step to take back now. If its action is still writing, this waits:
 * without the elements of a deleted layer, for example, only half of the
 * deletion would be undone.
 */
async function nextToTake(firecallId: string, email: string) {
  const step = lastStep(firecallId, email);
  if (!step) return undefined;
  if (step.pending) {
    waitingFor = step.id;
    try {
      await step.pending;
    } finally {
      waitingFor = undefined;
    }
  }
  // By id: the user may have done something else in the meantime.
  return takeUndo(firecallId, email, step.id);
}

export default function useUndo() {
  const firecallId = useFirecallId();
  const { email } = useFirebaseLogin();
  const steps = useSyncExternalStore(
    subscribeUndo,
    () => getUndoSteps(firecallId, email),
    () => getUndoSteps(undefined, undefined)
  );

  const undo = useCallback((): Promise<UndoResult | undefined> => {
    const run = async (): Promise<UndoResult | undefined> => {
      if (!firecallId || !email) return undefined;
      const step = await nextToTake(firecallId, email);
      if (!step) return undefined;
      try {
        return { step, outcome: await performUndo(firecallId, email, step) };
      } catch (err) {
        console.error('Failed to undo:', err);
        putBackUndo(firecallId, email, step);
        return { step, outcome: 'failed' };
      }
    };
    // Pressed again out of impatience, not to take back one more action.
    if (
      waitingFor !== undefined &&
      firecallId &&
      email &&
      lastStep(firecallId, email)?.id === waitingFor
    ) {
      return Promise.resolve(undefined);
    }
    const result = queue.then(run);
    queue = result;
    return result;
  }, [firecallId, email]);

  return { nextStep: steps[steps.length - 1] as UndoStep | undefined, undo };
}
