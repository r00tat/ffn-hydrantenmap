import 'server-only';

import { isInternalEmail } from '../../common/internalDomains';
import { firebaseAuth } from '../firebase/admin';

/**
 * Whether an account may be approved automatically: its address is internal and
 * confirmed. Anybody can register with any address, so the domain alone proves
 * nothing.
 *
 * The account record decides, not the ID token: a token issued before the
 * confirmation says "not verified" for up to an hour. `email` only saves the
 * lookup for external addresses. Throws if the account does not
 * exist, so a session that outlives its account cannot bring the user back.
 */
export async function hasVerifiedInternalEmail(
  uid: string,
  email: string | null | undefined,
): Promise<boolean> {
  if (!isInternalEmail(email)) return false;
  const user = await firebaseAuth.getUser(uid);
  return user.emailVerified && isInternalEmail(user.email);
}
