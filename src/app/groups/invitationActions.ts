'use server';
import 'server-only';

import {
  EMAIL_INVITATION_VALIDITY_DAYS,
  invitationExpiry,
  normalizeInvitationEmail,
  type AcceptInvitationResult,
  type GroupInvitationEntry,
  type InvitationPreview,
  type InvitationValidityDays,
} from '../../common/groupInvitation';
import { isSafeMailAddress } from '../../server/bugReport/reporterNotificationEmail';
import { firebaseAuth } from '../../server/firebase/admin';
import {
  acceptInvitation,
  createInvitation,
  declineInvitation,
  deleteInvitation,
  deleteOpenEmailInvitations,
  invitationsForUser,
  listInvitations,
  previewInvitation,
  readInvitation,
  sendInvitationMail,
} from '../../server/groups/groupInvitations';
import { actionPermissionRequired } from '../auth';
import { getGroups } from './groupHelpers';
import { assertTenantGroup } from './groupTypes';

/*
 * Group admins (`rollen.assign`) invite, the invited person accepts.
 *
 * The actions for the invited person take a Firebase ID token instead of the
 * session: an account that is not approved yet has no session.
 */

export type InviteByEmailResult =
  | { success: true; invitation: GroupInvitationEntry; mailSent: boolean }
  | { success: false; error: 'invalidEmail' };

async function requireInviter(groupId: string) {
  const session = await actionPermissionRequired(groupId, 'rollen.assign');
  assertTenantGroup(groupId);
  const group = (await getGroups()).find((g) => g.id === groupId);
  if (!group) throw new Error(`group ${groupId} does not exist`);
  return {
    groupName: group.name || groupId,
    createdBy: session.user.id,
    createdByName: session.user.name ?? '',
  };
}

export async function listInvitationsAction(
  groupId: string,
): Promise<GroupInvitationEntry[]> {
  await actionPermissionRequired(groupId, 'rollen.assign');
  return listInvitations(groupId);
}

/**
 * Takes the complete address and answers the same whether or not an account
 * exists: a group admin must not be able to look up users of other groups.
 */
export async function inviteByEmailAction(
  groupId: string,
  address: string,
): Promise<InviteByEmailResult> {
  const { groupName, ...inviter } = await requireInviter(groupId);
  const email = normalizeInvitationEmail(address);
  if (!isSafeMailAddress(email)) return { success: false, error: 'invalidEmail' };

  await deleteOpenEmailInvitations(groupId, email);
  const invitation = await createInvitation({
    groupId,
    email,
    multiUse: false,
    expiresAt: invitationExpiry(EMAIL_INVITATION_VALIDITY_DAYS, Date.now()),
    ...inviter,
  });
  const mailSent = await sendInvitationMail(invitation, groupName);
  return { success: true, invitation, mailSent };
}

export async function createInvitationLinkAction(
  groupId: string,
  options: { validityDays: InvitationValidityDays; multiUse: boolean },
): Promise<GroupInvitationEntry> {
  const { createdBy, createdByName } = await requireInviter(groupId);
  return createInvitation({
    groupId,
    multiUse: options.multiUse === true,
    expiresAt: invitationExpiry(options.validityDays, Date.now()),
    createdBy,
    createdByName,
  });
}

/** Checks the permission in the group of the invitation. */
export async function deleteInvitationAction(
  groupId: string,
  token: string,
): Promise<void> {
  await actionPermissionRequired(groupId, 'rollen.assign');
  const invitation = await readInvitation(token);
  if (invitation?.groupId !== groupId) return;
  await deleteInvitation(token);
}

/** For the page behind the link, also without an account: the token is the key. */
export async function getInvitationAction(
  token: string,
): Promise<InvitationPreview | undefined> {
  const invitation = await readInvitation(token);
  return invitation && previewInvitation(token, invitation);
}

async function verifiedUid(idToken: string): Promise<string> {
  return (await firebaseAuth.verifyIdToken(idToken, true)).sub;
}

export async function getMyInvitationsAction(
  idToken: string,
): Promise<InvitationPreview[]> {
  return invitationsForUser(await verifiedUid(idToken));
}

export async function acceptInvitationAction(
  token: string,
  idToken: string,
): Promise<AcceptInvitationResult> {
  return acceptInvitation(token, await verifiedUid(idToken));
}

export async function declineInvitationAction(
  token: string,
  idToken: string,
): Promise<boolean> {
  return declineInvitation(token, await verifiedUid(idToken));
}
