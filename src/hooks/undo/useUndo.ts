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
      const step = takeUndo(firecallId, email);
      if (!step) return undefined;
      try {
        return { step, outcome: await performUndo(firecallId, email, step) };
      } catch (err) {
        console.error('Failed to undo:', err);
        putBackUndo(firecallId, email, step);
        return { step, outcome: 'failed' };
      }
    };
    const result = queue.then(run);
    queue = result;
    return result;
  }, [firecallId, email]);

  return { nextStep: steps[steps.length - 1] as UndoStep | undefined, undo };
}
