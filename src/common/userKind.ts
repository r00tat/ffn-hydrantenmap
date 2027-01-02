import { isFirecallGuest } from './firecallGuest';

/**
 * What an account in the user administration stands for. Links and tests leave
 * accounts behind that would otherwise bury the real users.
 */

export interface UserKindInfo {
  displayName?: string;
  email?: string;
  firecall?: string;
  monitorLinkId?: string;
  testUser?: boolean;
}

/** Mail prefix of the accounts created by `createFirecallShareLink`. */
const GUEST_EMAIL_PREFIX = 'firecall+';

/** "Test", "Testuser", "Testbenutzer 2", but not "Testarossa" or "Protest". */
const TEST_WORD = /(^|[^\p{L}])test(user|benutzer|account|konto)?\d*(?![\p{L}\d])/iu;

/**
 * Account of a monitor link. It carries `firecall` only while a firecall is
 * shown, so `isFirecallGuest` alone misses it the rest of the time.
 */
export function isMonitorUser(user: UserKindInfo): boolean {
  return !!user.monitorLinkId;
}

/** Was this account created by a share link or a monitor link? */
export function isLinkUser(user: UserKindInfo): boolean {
  return (
    isMonitorUser(user) ||
    isFirecallGuest(user) ||
    !!user.email?.toLowerCase().startsWith(GUEST_EMAIL_PREFIX)
  );
}

/**
 * The mark set by an admin decides. Without one, name and mail address do; the
 * domain does not count.
 */
export function isTestUser(user: UserKindInfo): boolean {
  if (typeof user.testUser === 'boolean') return user.testUser;
  const localPart = user.email?.split('@')[0] ?? '';
  return TEST_WORD.test(user.displayName ?? '') || TEST_WORD.test(localPart);
}

export type UserKind = 'link' | 'test' | 'regular';

/** A guest named "Test" is still a link user: every account has one kind. */
export function userKind(user: UserKindInfo): UserKind {
  if (isLinkUser(user)) return 'link';
  return isTestUser(user) ? 'test' : 'regular';
}
