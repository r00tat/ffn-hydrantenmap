import {
  collection,
  getDocs,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import { computeAllFields } from '../common/computeFieldValue';
import { firestore } from '../components/firebase/firebase';
import {
  DataSchemaField,
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
} from '../components/firebase/firestore';
import { commitBatchLocal } from '../lib/firestoreClient';
import { noteDerivedWrite } from './undo/undoStore';

/** Recalculates the computed fields of all items in a layer. */
export async function recomputeLayerItems(
  firecallId: string,
  layerId: string,
  schema: DataSchemaField[] | undefined,
  email: string | null | undefined
): Promise<void> {
  if (!schema?.some((f) => f.type === 'computed' && f.formula)) return;
  const snapshot = await getDocs(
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
  if (snapshot.empty) return;

  const batch = writeBatch(firestore);
  const now = new Date().toISOString();
  const updates: { id: string; computed: Record<string, unknown> }[] = [];
  for (const d of snapshot.docs) {
    const fieldData = (d.data().fieldData || {}) as Record<
      string,
      string | number | boolean
    >;
    const computed = await computeAllFields(fieldData, schema);
    if (Object.keys(computed).length > 0) {
      batch.update(d.ref, {
        fieldData: { ...fieldData, ...computed },
        updatedAt: now,
        updatedBy: email,
      });
      updates.push({ id: d.id, computed });
    }
  }
  if (updates.length === 0) return;
  commitBatchLocal(batch, `Ebene ${layerId} neu berechnen`);
  updates.forEach(({ id, computed }) =>
    noteDerivedWrite(firecallId, FIRECALL_ITEMS_COLLECTION_ID, id, (after) => ({
      ...after,
      fieldData: { ...(after.fieldData as object | undefined), ...computed },
    }))
  );
}
