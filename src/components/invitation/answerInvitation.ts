import {
  acceptInvitationAction,
  declineInvitationAction,
} from '../../app/groups/invitationActions';
import type { AcceptInvitationResult } from '../../common/groupInvitation';
import { ensureFreshAuth } from '../../hooks/auth/ensureFreshAuth';
import { auth } from '../firebase/firebase';

async function idToken(): Promise<string> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('not signed in');
  return token;
}

/**
 * Accepts and then renews session and token: an account approved just now had
 * no session before, and the Firestore rules read the groups from the token.
 */
export async function acceptInvitation(token: string): Promise<AcceptInvitationResult> {
  const result = await acceptInvitationAction(token, await idToken());
  if (result.success) {
    try {
      await ensureFreshAuth(true);
      await auth.currentUser?.getIdToken(true);
    } catch (err) {
      // The membership is stored; loading the app again picks it up.
      console.warn('refreshing the session after joining failed', err);
    }
  }
  return result;
}

export async function declineInvitation(token: string): Promise<void> {
  await declineInvitationAction(token, await idToken());
}

/** A full load, so every provider starts with the new permissions. */
export function openAppWithNewPermissions() {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign('/');
}
