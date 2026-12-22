'use server';
import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';
import { isFeatureId, type FeatureId } from '../../common/features';
import {
  FIRECALL_COLLECTION_ID,
  GROUP_COLLECTION_ID,
} from '../../components/firebase/firestore';
import { firestore } from '../../server/firebase/admin';
import { getGroupFeatureInfo, invalidateGroupFeatures } from '../../server/groups/groupFeatureCache';
import { actionUserAuthorizedForFirecall, actionUserRequired } from '../auth';
import { actionPermissionRequired } from './permissionGuard';

export interface GroupFeatureActionResult {
  success: boolean;
  error?: 'unknownFeature' | 'saveFailed';
}

/**
 * Switches a module of a group on or off. One module per call with
 * `arrayUnion`/`arrayRemove`, so two people switching at the same time do not
 * overwrite each other. Nothing is deleted.
 */
export async function setGroupFeatureAction(request: {
  groupId: string;
  feature: FeatureId;
  enabled: boolean;
}): Promise<GroupFeatureActionResult> {
  const { groupId, feature, enabled } = request;
  try {
    const session = await actionPermissionRequired(groupId, 'gruppe.manage');
    if (!isFeatureId(feature)) return { success: false, error: 'unknownFeature' };
    await firestore
      .collection(GROUP_COLLECTION_ID)
      .doc(groupId)
      .set(
        {
          disabledFeatures:
            enabled === true ? FieldValue.arrayRemove(feature) : FieldValue.arrayUnion(feature),
          updatedAt: new Date().toISOString(),
          updatedBy: session.user.id,
        },
        { merge: true },
      );
    invalidateGroupFeatures(groupId);
    return { success: true };
  } catch (err) {
    console.error('setGroupFeatureAction failed', err);
    return { success: false, error: 'saveFailed' };
  }
}

/**
 * The switched-off modules of a firecall's group, for users who are not a
 * member and cannot read the group document: firecall guests and global
 * admins. Returns nothing else about the group.
 */
export async function getFirecallDisabledFeatures(firecallId: string): Promise<FeatureId[]> {
  const session = await actionUserRequired();
  let groupId: string | undefined;
  if (session.user.isAdmin) {
    const doc = await firestore.collection(FIRECALL_COLLECTION_ID).doc(firecallId).get();
    groupId = doc.data()?.group;
  } else {
    groupId = (await actionUserAuthorizedForFirecall(firecallId)).group;
  }
  return groupId ? (await getGroupFeatureInfo(groupId)).disabledFeatures : [];
}
