import { collection, getDocs } from 'firebase/firestore';
import {
  buildTimeline,
  type Timeline,
  type TimelineDoc,
} from '../../common/firecallTimeline';
import { firestore } from '../../components/firebase/firebase';
import {
  type AuditLogEntry,
  FIRECALL_AUDITLOG_COLLECTION_ID,
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  FIRECALL_LAYERS_COLLECTION_ID,
  FIRECALL_LOCATIONS_COLLECTION_ID,
} from '../../components/firebase/firestore';

/**
 * Reads the firecall once. No listeners: while someone looks at the past, a
 * change elsewhere must not move the steps under the pointer.
 */
export async function loadTimeline(firecallId: string): Promise<Timeline> {
  const read = async (name: string) => {
    const snapshot = await getDocs(
      collection(firestore, FIRECALL_COLLECTION_ID, firecallId, name),
    );
    return snapshot.docs.map((d) => ({ ...d.data(), id: d.id }) as TimelineDoc);
  };
  const [item, layer, location, auditLog] = await Promise.all([
    read(FIRECALL_ITEMS_COLLECTION_ID),
    read(FIRECALL_LAYERS_COLLECTION_ID),
    read(FIRECALL_LOCATIONS_COLLECTION_ID),
    read(FIRECALL_AUDITLOG_COLLECTION_ID),
  ]);
  return buildTimeline({
    item,
    layer,
    location,
    auditLog: auditLog as unknown as AuditLogEntry[],
  });
}
