'use server';
import 'server-only';

import {
  deleteUserAccount,
  type DeleteAccountRefusal,
} from '../../server/auth/deleteUserAccount';
import { firebaseAuth } from '../../server/firebase/admin';

export interface DeleteAccountResult {
  deleted: boolean;
  reason?: DeleteAccountRefusal | 'failed';
}

/**
 * Deletes the caller's own account.
 *
 * Deliberately without a guard from `src/app/auth.ts`: those demand an
 * approved user, but somebody still waiting for approval must be able to leave
 * as well. The ID token proves who is calling, and only that account is
 * touched.
 */
export async function deleteOwnAccount(
  idToken: string,
): Promise<DeleteAccountResult> {
  try {
    const { uid } = await firebaseAuth.verifyIdToken(idToken, true);
    const reason = await deleteUserAccount(uid);
    if (reason) {
      console.warn(`account deletion for ${uid} refused: ${reason}`);
      return { deleted: false, reason };
    }
    console.info(`account ${uid} deleted by its user`);
    return { deleted: true };
  } catch (err) {
    console.error('account deletion failed', err);
    return { deleted: false, reason: 'failed' };
  }
}
