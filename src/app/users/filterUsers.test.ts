import { describe, expect, it } from 'vitest';
import { UserRecordExtended } from '../../common/users';
import {
  countUserKinds,
  defaultUserFilters,
  filterUsers,
  sortUsers,
} from './filterUsers';

function user(data: Partial<UserRecordExtended>): UserRecordExtended {
  return data as UserRecordExtended;
}

const member = user({
  uid: 'u1',
  displayName: 'Hans Huber',
  email: 'hans@ff-neusiedlamsee.at',
  feuerwehr: 'neusiedl',
  description: 'Zeugwart',
  groups: ['ffnd', 'allUsers'],
});

const guest = user({
  uid: 'u2',
  displayName: 'ORF (Einsatz-Gast Brand)',
  email: 'firecall+fc1-efgh@ff-neusiedlamsee.at',
  groups: ['allUsers'],
  firecall: 'fc1',
  firecallWrite: false,
});

const monitor = user({
  uid: 'u3',
  displayName: 'Monitor Florianstation',
  groups: ['allUsers'],
  monitorLinkId: 'link1',
});

const testUser = user({
  uid: 'u4',
  displayName: 'Testbenutzer',
  email: 'test@example.org',
});

const users = [member, guest, monitor, testUser];
const all = { ...defaultUserFilters, showLinkUsers: true, showTestUsers: true };

describe('filterUsers', () => {
  it('hides link and test users by default', () => {
    expect(filterUsers(users, defaultUserFilters)).toEqual([member]);
  });

  it('shows each kind on request', () => {
    expect(filterUsers(users, { ...defaultUserFilters, showLinkUsers: true })).toEqual([
      member,
      guest,
      monitor,
    ]);
    expect(filterUsers(users, { ...defaultUserFilters, showTestUsers: true })).toEqual([
      member,
      testUser,
    ]);
    expect(filterUsers(users, all)).toEqual(users);
  });

  it.each(['huber', 'HANS@', 'Neusiedl am See', 'zeugwart', 'huber hans', '  '])(
    'searches name, email, fire department and description: %s',
    (search) => {
      expect(filterUsers([member], { ...defaultUserFilters, search })).toEqual([member]);
    },
  );

  it('needs every word of the search', () => {
    expect(filterUsers([member], { ...defaultUserFilters, search: 'hans maier' })).toEqual([]);
  });

  it('combines the kinds with the search', () => {
    expect(filterUsers(users, { ...all, search: 'orf' })).toEqual([guest]);
  });

  it('filters by the membership in groupRoles, not the stale groups field', () => {
    const migrated = user({
      uid: 'u5',
      email: 'm@example.org',
      groups: ['allUsers', 'alt'],
      groupRoles: { neu: [] },
    });
    expect(filterUsers([migrated], { ...defaultUserFilters, groups: ['neu'] })).toEqual([
      migrated,
    ]);
    expect(filterUsers([migrated], { ...defaultUserFilters, groups: ['alt'] })).toEqual([]);
  });
});

describe('countUserKinds', () => {
  it('counts link and test users', () => {
    expect(countUserKinds(users)).toEqual({ linkUsers: 2, testUsers: 1 });
  });
});

describe('sortUsers', () => {
  const a = user({ uid: 'a', displayName: 'Anna', email: 'z@example.org' });
  const b = user({ uid: 'b', displayName: 'Österreicher', email: 'b@example.org' });
  const c = user({ uid: 'c', email: 'c@example.org' });

  it('sorts by name in both directions, with the email as fallback', () => {
    expect(sortUsers([b, c, a], 'name', 'asc').map((u) => u.uid)).toEqual(['a', 'c', 'b']);
    expect(sortUsers([b, c, a], 'name', 'desc').map((u) => u.uid)).toEqual(['b', 'c', 'a']);
  });

  it('sorts by email', () => {
    expect(sortUsers([a, c, b], 'email', 'asc').map((u) => u.uid)).toEqual(['b', 'c', 'a']);
  });
});
