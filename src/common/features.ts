/**
 * Modules a group can switch off. Independent of permissions: a module is
 * usable when the group has it **and** the user may use it.
 *
 * Pure, without Firebase imports: server guards, hooks and tests share the
 * same logic. Background: docs/gruppen-funktionen.md.
 */
import { ancestorGroupIds, type HierarchyGroup } from './groupHierarchy';
import { isTenantGroupId } from './tenantGroups';

/**
 * Which group decides:
 * - `group`: the selected group, inside a firecall the firecall's group
 * - `firecall`: the firecall's group
 * - `tool`: the user's own groups, inside a firecall the firecall's group
 */
export type FeatureScope = 'group' | 'firecall' | 'tool';

/**
 * The IDs are persisted in `groups/{groupId}.disabledFeatures` — never rename.
 * Only disabled modules are stored, so a new module is on everywhere.
 */
export const FEATURE_SCOPES = {
  fahrtenbuch: 'group',
  atemschutz: 'group',
  geraete: 'group',
  bekleidung: 'group',
  einteilung: 'group',
  kennzeichen: 'group',
  risikoobjekte: 'group',
  kostenersatz: 'firecall',
  geschaeftsbuch: 'firecall',
  chat: 'firecall',
  sybos: 'firecall',
  loeschwasser: 'firecall',
  hochwasser: 'firecall',
  schadstoff: 'tool',
  rettungskarten: 'tool',
  ki: 'tool',
} as const satisfies Record<string, FeatureScope>;
export type FeatureId = keyof typeof FEATURE_SCOPES;
export const FEATURE_IDS = Object.keys(FEATURE_SCOPES) as FeatureId[];

/** One module, or several of which one is enough. */
export type FeatureRequirement = FeatureId | readonly FeatureId[];

/** The defect list holds defects of vehicles and of breathing apparatus. */
export const MANGEL_FEATURES = ['fahrtenbuch', 'atemschutz'] as const satisfies FeatureId[];

/** The fields of a group document the decision depends on. */
export interface FeatureGroup {
  id?: string;
  parentId?: string | null;
  disabledFeatures?: unknown;
}

export function isFeatureId(value: unknown): value is FeatureId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(FEATURE_SCOPES, value)
  );
}

/** Known IDs only, unique and in catalog order. */
export function sanitizeDisabledFeatures(value: unknown): FeatureId[] {
  if (!Array.isArray(value)) return [];
  return FEATURE_IDS.filter((id) => value.includes(id));
}

/**
 * Does the group have the module? An unknown group counts as "yes": while
 * groups are loading or a read failed, a wrongly missing module would hurt
 * more during an operation than one shown too many.
 */
export function isFeatureEnabled(
  group: FeatureGroup | undefined,
  requirement: FeatureRequirement,
): boolean {
  const disabled = sanitizeDisabledFeatures(group?.disabledFeatures);
  const features: readonly FeatureId[] =
    typeof requirement === 'string' ? [requirement] : requirement;
  return features.length === 0 || features.some((f) => !disabled.includes(f));
}

/** Does any of the groups have the module? Without a tenant group: yes. */
export function isFeatureEnabledInAny(
  groups: readonly FeatureGroup[],
  requirement: FeatureRequirement,
): boolean {
  const tenants = groups.filter((g) => isTenantGroupId(g.id));
  return tenants.length === 0 || tenants.some((g) => isFeatureEnabled(g, requirement));
}

/**
 * The groups without another own group below them. Members of a brigade are
 * members of its parent groups as well; without this a tool would stay
 * visible through the district.
 */
export function lowestGroups<T extends FeatureGroup>(groups: readonly T[]): T[] {
  const tenants = groups.filter((g) => isTenantGroupId(g.id));
  const hierarchy: HierarchyGroup[] = tenants.map((g) => ({
    id: g.id,
    name: '',
    parentId: g.parentId,
  }));
  const parents = new Set(
    tenants.flatMap((g) => ancestorGroupIds(g.id as string, hierarchy)),
  );
  const lowest = tenants.filter((g) => !parents.has(g.id as string));
  // A cycle in the data makes every group a parent; then all of them count.
  return lowest.length > 0 ? lowest : tenants;
}

/** Tools have no group of their own: any of the lowest own groups decides. */
export function isToolEnabled(
  groups: readonly FeatureGroup[],
  requirement: FeatureRequirement,
): boolean {
  return isFeatureEnabledInAny(lowestGroups(groups), requirement);
}
