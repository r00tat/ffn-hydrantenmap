import { feuerwehren } from '../../common/feuerwehren';
import { userMemberGroupIds } from '../../common/userGroupRoles';
import { userKind } from '../../common/userKind';
import { UserRecordExtended } from '../../common/users';

export interface UserFilters {
  /** Words that must all occur in name, email, fire department or description. */
  search: string;
  groups: string[];
  /**
   * Show accounts created by share and monitor links. Off by default: every
   * link creates a user, and they would dominate the list.
   */
  showLinkUsers: boolean;
  showTestUsers: boolean;
}

export const defaultUserFilters: UserFilters = {
  search: '',
  groups: [],
  showLinkUsers: false,
  showTestUsers: false,
};

export type UserSortField = 'name' | 'email' | 'feuerwehr';

export function feuerwehrName(user: UserRecordExtended): string {
  const id = user.feuerwehr || '';
  return feuerwehren[id]?.name ?? id;
}

export function filterUsers(
  users: UserRecordExtended[],
  filters: UserFilters,
): UserRecordExtended[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean);
  return users.filter((user) => {
    const kind = userKind(user);
    if (kind === 'link' && !filters.showLinkUsers) return false;
    if (kind === 'test' && !filters.showTestUsers) return false;

    if (words.length > 0) {
      const text = [
        user.displayName,
        user.email,
        user.feuerwehr,
        feuerwehrName(user),
        user.description,
      ]
        .join(' ')
        .toLowerCase();
      if (!words.every((word) => text.includes(word))) return false;
    }
    if (filters.groups.length > 0) {
      // Membership comes from `groupRoles`; nobody maintains the old field
      // `groups` any more.
      const userGroups = userMemberGroupIds(user);
      if (!filters.groups.some((g) => userGroups.includes(g))) return false;
    }
    return true;
  });
}

export function countUserKinds(users: UserRecordExtended[]) {
  const kinds = users.map(userKind);
  return {
    linkUsers: kinds.filter((kind) => kind === 'link').length,
    testUsers: kinds.filter((kind) => kind === 'test').length,
  };
}

function sortValue(user: UserRecordExtended, field: UserSortField): string {
  if (field === 'email') return user.email ?? '';
  if (field === 'feuerwehr') return feuerwehrName(user);
  return user.displayName || user.email || '';
}

export function sortUsers(
  users: UserRecordExtended[],
  field: UserSortField,
  direction: 'asc' | 'desc',
): UserRecordExtended[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...users].sort(
    (a, b) => factor * sortValue(a, field).localeCompare(sortValue(b, field), 'de'),
  );
}
