import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from '../firebase/admin';
import { FIRECALL_COLLECTION_ID } from '../../components/firebase/firestore';
import {
  buildFirecallFromAlarms,
  DEFAULT_EINSATZ_FW,
} from '../../components/FirecallItems/einsatzDefaults';
import { findRelatedAlarms, pickPrimaryAlarm } from '../../common/alarmMatch';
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

/**
 * Sperrdokument je Einsatz, Schlüssel `{groupId}_{Hauptalarm}`. Zwei Aufrufe
 * für Alarme desselben Einsatzes (Sirene und SA kommen fast gleichzeitig)
 * lesen und schreiben dasselbe Dokument in ihrer Transaktion; Firestore
 * serialisiert sie, der zweite sieht den Einsatz des ersten. Eine Abfrage
 * über die Alarm-IDs allein sperrt nichts: Sie findet den noch nicht
 * geschriebenen Einsatz des anderen Aufrufs nicht.
 */
export const INCIDENT_LOCK_COLLECTION_ID = 'blaulichtSmsIncident';

type Transaction = FirebaseFirestore.Transaction;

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

function isUsable(
  data: FirebaseFirestore.DocumentData | undefined,
  groupId: string,
): data is FirebaseFirestore.DocumentData {
  return !!data && data.deleted !== true && data.group === groupId;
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
  tx: Transaction,
  alarmIds: string[],
  groupId: string,
): Promise<LinkedFirecall[]> {
  const collection = firestore.collection(FIRECALL_COLLECTION_ID);
  const ids = alarmIds.slice(0, FIRESTORE_QUERY_LIMIT);
  const [scalarSnap, arraySnap] = await Promise.all([
    tx.get(collection.where('blaulichtSmsAlarmId', 'in', ids)),
    tx.get(collection.where('blaulichtSmsAlarmIds', 'array-contains-any', ids)),
  ]);

  const seen = new Set<string>();
  const result: LinkedFirecall[] = [];
  for (const doc of [...scalarSnap.docs, ...arraySnap.docs]) {
    if (seen.has(doc.id)) continue;
    seen.add(doc.id);
    const data = doc.data();
    // Never return (or leak) a firecall of a different group, even if it
    // links the same alarm id.
    if (!isUsable(data, groupId)) continue;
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
 *   (`created: false`). Nothing else on the firecall changes. A firecall that
 *   links the alarm itself wins over the others, and an alarm that already
 *   hangs on another firecall is never linked a second time — a repeated
 *   call changes nothing.
 * - Otherwise a new firecall is written with all related alarm ids, together
 *   with the incident lock (`INCIDENT_LOCK_COLLECTION_ID`), in one
 *   transaction.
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
  const primary = pickPrimaryAlarm(related);
  const collection = firestore.collection(FIRECALL_COLLECTION_ID);
  const lockRef = firestore
    .collection(INCIDENT_LOCK_COLLECTION_ID)
    .doc(`${groupId}_${primary.alarmId}`);

  return firestore.runTransaction(async (tx) => {
    const now = new Date().toISOString();
    // Alle Lesezugriffe vor dem ersten Schreiben (Regel der Transaktion).
    const linkedFirecalls = await findLinkedFirecalls(tx, relatedIds, groupId);
    const lockSnap = await tx.get(lockRef);
    const lockedId = lockSnap.exists
      ? (lockSnap.data()?.firecallId as string | undefined)
      : undefined;
    let lockedFirecall: LinkedFirecall | undefined;
    if (lockedId && !linkedFirecalls.some((f) => f.id === lockedId)) {
      const snap = await tx.get(collection.doc(lockedId));
      const data = snap.exists ? snap.data() : undefined;
      if (isUsable(data, groupId)) lockedFirecall = { id: lockedId, data };
    }

    const candidates = lockedFirecall
      ? [...linkedFirecalls, lockedFirecall]
      : linkedFirecalls;
    const existing =
      candidates.find((f) =>
        linkedAlarmIds(f.data).includes(alarm.alarmId),
      ) ?? candidates[0];

    if (existing) {
      const linked = linkedAlarmIds(existing.data);
      const linkedAnywhere = new Set(
        candidates.flatMap((f) => linkedAlarmIds(f.data)),
      );
      const missing = relatedIds.filter((id) => !linkedAnywhere.has(id));
      if (missing.length > 0) {
        // Ohne Array (alter Einsatz mit nur `blaulichtSmsAlarmId`) entstünde
        // sonst ein Array ohne den ursprünglichen Alarm.
        const append = existing.data.blaulichtSmsAlarmIds
          ? missing
          : [...linked, ...missing];
        tx.update(collection.doc(existing.id), {
          blaulichtSmsAlarmIds: FieldValue.arrayUnion(...append),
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
    const newRef = collection.doc();
    tx.set(newRef, firecallData);
    tx.set(lockRef, {
      firecallId: newRef.id,
      group: groupId,
      alarmId: primary.alarmId,
      created: now,
    });
    return {
      id: newRef.id,
      name: firecallData.name as string,
      group: groupId,
      blaulichtSmsAlarmId: alarm.alarmId,
      blaulichtSmsAlarmIds: relatedIds,
      addedAlarmIds: [],
      created: true,
    };
  });
}
