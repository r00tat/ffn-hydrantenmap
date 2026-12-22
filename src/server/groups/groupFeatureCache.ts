import 'server-only';

import { sanitizeDisabledFeatures, type FeatureId } from '../../common/features';
import { GROUP_COLLECTION_ID } from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';

export interface GroupFeatureInfo {
  id: string;
  disabledFeatures: FeatureId[];
  parentId?: string | null;
}

/** Other instances follow a change after this time at the latest. */
export const GROUP_FEATURE_TTL_MS = 60_000;

const cache = new Map<string, { info: Promise<GroupFeatureInfo>; expires: number }>();

async function load(groupId: string): Promise<GroupFeatureInfo> {
  const snapshot = await firestore.collection(GROUP_COLLECTION_ID).doc(groupId).get();
  const data = snapshot.data();
  return {
    id: groupId,
    disabledFeatures: sanitizeDisabledFeatures(data?.disabledFeatures),
    parentId: data?.parentId ?? null,
  };
}

/**
 * The switched-off modules of a group, at most one read per group, minute and
 * instance. A failed read counts as "nothing disabled" and is not cached: the
 * switch is no access protection, and an outage must not lock an operation.
 */
export async function getGroupFeatureInfo(groupId: string): Promise<GroupFeatureInfo> {
  const cached = cache.get(groupId);
  if (cached && cached.expires > Date.now()) return cached.info;

  // Caching the promise lets concurrent calls share one read.
  const entry = {
    info: load(groupId).catch((err): GroupFeatureInfo => {
      console.error(`failed to load features of group ${groupId}`, err);
      if (cache.get(groupId) === entry) cache.delete(groupId);
      return { id: groupId, disabledFeatures: [] };
    }),
    expires: Date.now() + GROUP_FEATURE_TTL_MS,
  };
  cache.set(groupId, entry);
  return entry.info;
}

/** Without an ID the whole cache is dropped. */
export function invalidateGroupFeatures(groupId?: string): void {
  if (groupId) cache.delete(groupId);
  else cache.clear();
}
