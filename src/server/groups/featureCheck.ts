import 'server-only';

import { ApiException } from '../../app/api/errors';
import {
  isFeatureEnabled,
  isFeatureEnabledInAny,
  type FeatureRequirement,
} from '../../common/features';
import { isTenantGroupId } from '../../common/tenantGroups';
import { getGroupFeatureInfo } from './groupFeatureCache';

/**
 * Server side of the module switch. Deliberately without a session: guards,
 * API routes, MCP and scheduled jobs all identify their caller differently.
 */

export async function groupHasFeature(
  groupId: string | undefined,
  requirement: FeatureRequirement,
): Promise<boolean> {
  if (!groupId) return true;
  return isFeatureEnabled(await getGroupFeatureInfo(groupId), requirement);
}

/** Throws 403 when the group has switched the module off. */
export async function assertGroupFeature(
  groupId: string | undefined,
  requirement: FeatureRequirement,
): Promise<void> {
  if (await groupHasFeature(groupId, requirement)) return;
  throw new ApiException(`feature ${requirement} is disabled for group ${groupId}`, {
    status: 403,
  });
}

function loadGroups(groupIds: readonly string[]) {
  return Promise.all(groupIds.filter(isTenantGroupId).map(getGroupFeatureInfo));
}

/** For data shared with several groups: one of them is enough. */
export async function anyGroupHasFeature(
  groupIds: readonly string[],
  requirement: FeatureRequirement,
): Promise<boolean> {
  return isFeatureEnabledInAny(await loadGroups(groupIds), requirement);
}

/**
 * For tools without a group of their own. More lenient than the menu, which
 * looks at the lowest groups: inside a firecall of the district the district
 * decides, and these requests do not name the firecall.
 */
export async function toolIsEnabled(
  groupIds: readonly string[],
  requirement: FeatureRequirement,
): Promise<boolean> {
  return anyGroupHasFeature(groupIds, requirement);
}

export async function assertToolFeature(
  groupIds: readonly string[],
  requirement: FeatureRequirement,
): Promise<void> {
  if (await toolIsEnabled(groupIds, requirement)) return;
  throw new ApiException(`feature ${requirement} is disabled for the groups of the user`, {
    status: 403,
  });
}
