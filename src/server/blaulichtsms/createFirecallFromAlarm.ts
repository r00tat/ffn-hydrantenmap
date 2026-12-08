import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '../firebase/admin';
import { FIRECALL_COLLECTION_ID } from '../../components/firebase/firestore';
import {
  buildFirecallFromAlarms,
  DEFAULT_EINSATZ_FW,
} from '../../components/FirecallItems/einsatzDefaults';
import { findRelatedAlarms } from '../../common/alarmMatch';
import type { BlaulichtSmsAlarm } from '../../common/blaulichtsms';

export interface CreateFirecallResult {
  id: string;
  name: string;
  group: string;
  /** Der Alarm, für den der Aufruf kam. */
  blaulichtSmsAlarmId: string;
  /** Alle Alarme, die danach mit dem Einsatz verknüpft sind. */
  blaulichtSmsAlarmIds: string[];
  /** Bei diesem Aufruf an einen bestehenden Einsatz angehängte Alarme. */
  addedAlarmIds: string[];
  created: boolean;
}

// Firestore caps both `in` and `array-contains-any` at 30 values per query.
const FIRESTORE_QUERY_LIMIT = 30;

interface LinkedFirecall {
  id: string;
  data: FirebaseFirestore.DocumentData;
}

function linkedAlarmIds(data: FirebaseFirestore.DocumentData): string[] {
  return (
    (data.blaulichtSmsAlarmIds as string[] | undefined) ??
    (data.blaulichtSmsAlarmId ? [data.blaulichtSmsAlarmId as string] : [])
  );
}

/**
 * Non-deleted firecalls of `groupId` linked to any of `alarmIds`, oldest first.
 *
 * The `deleted` and `group` filters are applied in JS (not in the query): a
 * Firestore `!=` filter would exclude documents missing the `deleted` field
 * entirely, and combining `group` with `array-contains-any` would need a
 * composite index.
 */
async function findLinkedFirecalls(
  alarmIds: string[],
  groupId: string,
): Promise<LinkedFirecall[]> {
  const collection = firestore.collection(FIRECALL_COLLECTION_ID);
  const ids = alarmIds.slice(0, FIRESTORE_QUERY_LIMIT);
  const [scalarSnap, arraySnap] = await Promise.all([
    collection.where('blaulichtSmsAlarmId', 'in', ids).get(),
    collection.where('blaulichtSmsAlarmIds', 'array-contains-any', ids).get(),
  ]);

  const seen = new Set<string>();
  const result: LinkedFirecall[] = [];
  for (const doc of [...scalarSnap.docs, ...arraySnap.docs]) {
    if (seen.has(doc.id)) continue;
    seen.add(doc.id);
    const data = doc.data();
    // Never return (or leak) a firecall of a different group, even if it
    // links the same alarm id.
    if (data.deleted === true || data.group !== groupId) continue;
    result.push({ id: doc.id, data });
  }
  return result.sort((a, b) =>
    String(a.data.created ?? '').localeCompare(String(b.data.created ?? '')),
  );
}

/**
 * Creates a Firecall from a BlaulichtSMS alarm, merging alarms of the same
 * incident (see `findRelatedAlarms`).
 *
 * - If a non-deleted firecall of the group is already linked to the alarm or
 *   to any related alarm, the missing alarm ids are appended to it
 *   (`created: false`). Nothing else on the firecall changes.
 * - Otherwise a new firecall is written with all related alarm ids.
 *
 * `alarms` is the full alarm list of the group; without it only `alarm`
 * itself is considered.
 */
export async function createFirecallFromAlarm(
  alarm: BlaulichtSmsAlarm,
  groupId: string,
  owner: string,
  alarms: readonly BlaulichtSmsAlarm[] = [alarm],
): Promise<CreateFirecallResult> {
  const related = findRelatedAlarms(alarm, alarms);
  const relatedIds = related.map((a) => a.alarmId);
  const now = new Date().toISOString();

  const [existing] = await findLinkedFirecalls(relatedIds, groupId);
  if (existing) {
    const linked = linkedAlarmIds(existing.data);
    const missing = relatedIds.filter((id) => !linked.includes(id));
    if (missing.length > 0) {
      await firestore
        .collection(FIRECALL_COLLECTION_ID)
        .doc(existing.id)
        .update({
          blaulichtSmsAlarmIds: FieldValue.arrayUnion(...missing),
          updatedAt: now,
          updatedBy: owner,
        });
    }
    return {
      id: existing.id,
      name: existing.data.name,
      group: existing.data.group,
      blaulichtSmsAlarmId: alarm.alarmId,
      blaulichtSmsAlarmIds: [...linked, ...missing],
      addedAlarmIds: missing,
      created: false,
    };
  }

  const firecallData = {
    ...buildFirecallFromAlarms(related),
    group: groupId,
    fw: DEFAULT_EINSATZ_FW,
    deleted: false,
    user: owner,
    created: now,
    updatedAt: now,
    updatedBy: owner,
  };

  const newDoc = await firestore
    .collection(FIRECALL_COLLECTION_ID)
    .add(firecallData);
  return {
    id: newDoc.id,
    name: firecallData.name as string,
    group: groupId,
    blaulichtSmsAlarmId: alarm.alarmId,
    blaulichtSmsAlarmIds: relatedIds,
    addedAlarmIds: [],
    created: true,
  };
}
