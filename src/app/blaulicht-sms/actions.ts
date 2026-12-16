'use server';
import 'server-only';

import { actionUserRequired } from '../auth';
import { firestore } from '../../server/firebase/admin';
import { fetchBlaulichtSmsAlarmsCached } from '../../server/blaulichtsms/alarmCache';
import { ApiException } from '../api/errors';
import { isAuthorizedForFirecall } from './groupFilter';
import type { BlaulichtSmsAlarm } from '../../common/blaulichtsms';
import type { ExistingFirecall } from '../../components/FirecallItems/duplicateFirecallCheck';

export type { BlaulichtSmsAlarm };

export async function getBlaulichtSmsAlarms(
  groupId: string
): Promise<BlaulichtSmsAlarm[]> {
  const session = await actionUserRequired();

  const userGroups = session.user.groups ?? [];
  if (!session.user.isAdmin && !userGroups.includes(groupId)) {
    // User is not a member of this group — refuse to load alarms.
    // Return an empty list (instead of throwing) so the dialog stays usable.
    return [];
  }

  try {
    return await fetchBlaulichtSmsAlarmsCached(groupId);
  } catch (err) {
    // A 404 means the group simply has no BlaulichtSMS config — a normal,
    // expected state that was silent before. Only log unexpected failures.
    if (!(err instanceof ApiException && err.status === 404)) {
      console.error(
        `Failed to fetch BlaulichtSMS alarms for group "${groupId}":`,
        err
      );
    }
    return [];
  }
}

export async function getBlaulichtSmsAlarmById(
  groupId: string,
  alarmId: string
): Promise<BlaulichtSmsAlarm | null> {
  await actionUserRequired();
  try {
    const alarms = await getBlaulichtSmsAlarms(groupId);
    return alarms.find((a) => a.alarmId === alarmId) ?? null;
  } catch (err) {
    console.error(`BlaulichtSMS: Failed to fetch alarms for group "${groupId}":`, err);
    return null;
  }
}

export async function getFirecallsByAlarmIds(
  alarmIds: string[]
): Promise<Record<string, ExistingFirecall>> {
  const session = await actionUserRequired();

  if (alarmIds.length === 0) return {};

  const userGroups = session.user.groups ?? [];
  const userFirecall = session.user.firecall;
  const isAdmin = session.user.isAdmin;

  const results: Record<string, ExistingFirecall> = {};
  // Firestore caps both `in` and `array-contains-any` at 30 values per query.
  const FIRESTORE_QUERY_LIMIT = 30;
  const chunks: string[][] = [];
  for (let i = 0; i < alarmIds.length; i += FIRESTORE_QUERY_LIMIT) {
    chunks.push(alarmIds.slice(i, i + FIRESTORE_QUERY_LIMIT));
  }

  for (const chunk of chunks) {
    // The `deleted` filter is applied in JS (not in the query) because a
    // Firestore `!=` filter silently excludes documents that lack the field
    // entirely — those firecalls would then be invisible here and the duplicate
    // warning in the Einsatz dialog would not fire for them.
    const [scalarSnap, arraySnap] = await Promise.all([
      firestore.collection('call').where('blaulichtSmsAlarmId', 'in', chunk).get(),
      firestore
        .collection('call')
        .where('blaulichtSmsAlarmIds', 'array-contains-any', chunk)
        .get(),
    ]);

    const seenDocIds = new Set<string>();
    for (const doc of [...scalarSnap.docs, ...arraySnap.docs]) {
      if (seenDocIds.has(doc.id)) continue;
      seenDocIds.add(doc.id);

      const data = doc.data();
      if (data.deleted === true) continue;
      // Only expose firecalls the user is authorized for; otherwise this leaks
      // ids/names of firecalls from other groups.
      if (
        !isAuthorizedForFirecall(
          data.group,
          doc.id,
          userGroups,
          userFirecall,
          isAdmin
        )
      ) {
        continue;
      }

      // Map every alarm id of this firecall that was part of the request chunk
      // so both primary and Nachalarm ids get badged.
      const fcAlarmIds =
        (data.blaulichtSmsAlarmIds as string[] | undefined) ??
        (data.blaulichtSmsAlarmId ? [data.blaulichtSmsAlarmId] : []);
      for (const aid of fcAlarmIds) {
        if (chunk.includes(aid)) {
          results[aid] = {
            id: doc.id,
            name: data.name,
            group: data.group,
            alarmIds: fcAlarmIds,
          };
        }
      }
    }
  }

  return results;
}
