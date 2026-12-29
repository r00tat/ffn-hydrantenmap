import {
  collection,
  deleteField,
  doc,
  getDocsFromCache,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auditActionForUpdate } from '../../common/auditAction';
import { isStreetRoutingItem } from '../../common/connectionGeometry';
import {
  applyUndoPatch,
  changedSince,
  undoPatch,
  type UndoChange,
} from '../../common/undoChange';
import { firestore } from '../../components/firebase/firebase';
import {
  DataSchemaField,
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  MultiPointItem,
} from '../../components/firebase/firestore';
import { ensureConnectionDerived } from '../../components/FirecallItems/elements/connection/ensureConnectionDerived';
import { commitBatchLocal, updateDocLocal } from '../../lib/firestoreClient';
import { cachedDocData } from '../cachedDocData';
import { recomputeLayerItems } from '../recomputeLayerItems';
import { logAuditChange } from '../useAuditLog';
import type { UndoStep } from './undoStore';

/** A Firestore batch takes at most 500 writes. */
const BATCH_LIMIT = 400;

export type UndoOutcome = 'done' | 'changedSince' | 'layerInUse';

/**
 * Somebody may have put elements into a layer after it was created. They would
 * lose their layer, so it is no longer ours to take back.
 */
async function layerHasOtherItems(
  firecallId: string,
  layerId: string,
  step: UndoStep
): Promise<boolean> {
  const own = new Set(step.changes.map((c) => c.id));
  const snapshot = await getDocsFromCache(
    query(
      collection(
        firestore,
        FIRECALL_COLLECTION_ID,
        firecallId,
        FIRECALL_ITEMS_COLLECTION_ID
      ),
      where('layer', '==', layerId)
    )
  );
  return snapshot.docs.some(
    (d) => !own.has(d.id) && d.data().deleted !== true
  );
}

/**
 * Takes a step back: all of its elements or none. Reads only the local cache
 * and writes locally, so it works offline and never waits for the server.
 */
export async function performUndo(
  firecallId: string,
  user: string,
  step: UndoStep
): Promise<UndoOutcome> {
  const refOf = (c: UndoChange) =>
    doc(firestore, FIRECALL_COLLECTION_ID, firecallId, c.collection, c.id);

  const current = await Promise.all(
    step.changes.map((c) => cachedDocData(refOf(c)))
  );
  const writes = step.changes.map((change, index) => {
    const data = current[index];
    if (!data || changedSince(change, data)) return undefined;
    const patch = undoPatch(change, data);
    return { change, data, patch, next: applyUndoPatch(data, patch) };
  });
  if (!writes.every((w) => w !== undefined)) return 'changedSince';

  for (const change of step.changes) {
    if (
      change.type === 'layer' &&
      !change.before &&
      (await layerHasOtherItems(firecallId, change.id, step))
    ) {
      return 'layerInUse';
    }
  }

  const now = new Date().toISOString();
  const updates = writes.map(({ change, patch }) => ({
    ref: refOf(change),
    data: {
      ...patch.set,
      ...Object.fromEntries(patch.remove.map((key) => [key, deleteField()])),
      updatedAt: now,
      updatedBy: user,
    },
  }));
  // `update` and not `set`: a document that is gone must not come back as a
  // stub, and maps are replaced instead of merged.
  if (updates.length === 1) {
    updateDocLocal(updates[0].ref, updates[0].data);
  } else {
    for (let i = 0; i < updates.length; i += BATCH_LIMIT) {
      const batch = writeBatch(firestore);
      updates
        .slice(i, i + BATCH_LIMIT)
        .forEach(({ ref, data }) => batch.update(ref, data));
      commitBatchLocal(batch, `Rückgängig: ${updates.length} Elemente`);
    }
  }

  for (const { change, data, next } of writes) {
    logAuditChange(firecallId, user, {
      action: auditActionForUpdate(data, next),
      elementType: change.type,
      elementId: change.id,
      elementName: change.name,
      previousValue: data,
      newValue: { ...next, updatedAt: now, updatedBy: user },
    });

    // Not awaited: both ask services on the network and catch their errors.
    if (next.deleted === true) continue;
    if (isStreetRoutingItem(change.type)) {
      void ensureConnectionDerived(firecallId, {
        ...next,
        id: change.id,
        type: change.type,
      } as MultiPointItem);
    }
    if (change.type === 'layer' && change.changed.includes('dataSchema')) {
      void recomputeLayerItems(
        firecallId,
        change.id,
        next.dataSchema as DataSchemaField[] | undefined,
        user
      ).catch((err) =>
        console.error('Failed to recompute the layer after an undo:', err)
      );
    }
  }
  return 'done';
}
