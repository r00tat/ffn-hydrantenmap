import 'server-only';

import { ancestorGroupIds, type HierarchyGroup } from '../../common/groupHierarchy';
import { effectiveGroupRoles, type UserRolesSource } from '../../common/userGroupRoles';
import { changeUserRoles } from './changeUserRoles';

/**
 * Adds a user without a role to the group and to every group above it that the
 * user is not in yet. Whoever is a member of a group is a member of all its
 * parents (docs/berechtigungen.md).
 *
 * Does **not** check whether the caller may do that.
 */
export async function addGroupMember(
  uid: string,
  groupId: string,
  user: UserRolesSource,
  groups: HierarchyGroup[],
): Promise<void> {
  await changeUserRoles(uid, { kind: 'addMember', groupId }, user);
  const memberOf = effectiveGroupRoles(user);
  for (const ancestorId of ancestorGroupIds(groupId, groups)) {
    if (Object.prototype.hasOwnProperty.call(memberOf, ancestorId)) continue;
    // Read afresh: `user` does not know the change from above.
    await changeUserRoles(uid, { kind: 'addMember', groupId: ancestorId });
  }
}
