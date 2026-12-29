import { doc } from 'firebase/firestore';
import type { DocData, UndoKind } from '../../common/undoChange';
import { firestore } from '../../components/firebase/firebase';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
} from '../../components/firebase/firestore';
import { cachedDocData } from '../cachedDocData';
import { pushUndo } from './undoStore';

export interface UndoablePatch {
  id: string;
  type: string;
  name?: string;
  /** The fields written with `merge`. */
  patch: DocData;
}

/**
 * Puts merging writes to elements on the undo stack as one step.
 *
 * **Call it before the write, without waiting for it.** The callers only know
 * the fields they change, but the undo needs the whole document to notice a
 * foreign change. The Firestore SDK works its queue in order, so a cache read
 * issued before the write still returns the previous state — and the write
 * itself stays synchronous.
 */
export async function recordItemPatches(
  firecallId: string,
  user: string | null | undefined,
  kind: UndoKind,
  patches: UndoablePatch[]
): Promise<void> {
  if (!user || !firecallId || firecallId === 'unknown') return;
  const changes = await Promise.all(
    patches.map(async ({ id, type, name, patch }) => {
      const before = await cachedDocData(
        doc(
          firestore,
          FIRECALL_COLLECTION_ID,
          firecallId,
          FIRECALL_ITEMS_COLLECTION_ID,
          id
        )
      );
      return (
        before && {
          collection: FIRECALL_ITEMS_COLLECTION_ID,
          id,
          type,
          name: name || '',
          before,
          after: { ...before, ...patch },
        }
      );
    })
  );
  // Without the previous state of every element the action cannot be taken
  // back as a whole; half of it would be worse than none.
  const complete = changes.filter((c) => c !== undefined);
  if (complete.length !== patches.length) return;
  pushUndo({ firecallId, user, kind, changes: complete });
}
