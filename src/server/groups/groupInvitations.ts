import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';
import { isTruthy } from '../../common/boolish';
import { ancestorGroupIds } from '../../common/groupHierarchy';
import {
  GROUP_INVITATION_COLLECTION_ID,
  INVITATION_PATH_PREFIX,
  invitationStatus,
  normalizeInvitationEmail,
  type AcceptInvitationError,
  type AcceptInvitationResult,
  type GroupInvitationDoc,
  type GroupInvitationEntry,
  type InvitationPreview,
} from '../../common/groupInvitation';
import {
  awaitsKostenersatzChoice,
  effectiveGroupRoles,
} from '../../common/userGroupRoles';
import { isLinkUser } from '../../common/userKind';
import type { FirebaseUserInfo } from '../../common/users';
import { getGroups } from '../../app/groups/groupHelpers';
import { USER_COLLECTION_ID } from '../../components/firebase/firestore';
import { addGroupMember } from '../auth/addGroupMember';
import { getBaseUrl } from '../auth/baseUrl';
import { userSessionCache } from '../auth/userSessionCache';
import { generateShareToken } from '../fahrtenbuchShare/shareToken';
import { firebaseAuth, firestore } from '../firebase/admin';
import { buildMailMessage } from '../mail/buildMailMessage';
import { mailSender, sendRawMail } from '../mail/sendRawMail';

/** Finished invitations carry mail addresses: they go after this time. */
const KEEP_FINISHED_MS = 30 * 24 * 60 * 60 * 1000;

const TOKEN = /^[A-Za-z0-9_-]{32}$/;

export function isInvitationToken(token: unknown): token is string {
  return typeof token === 'string' && TOKEN.test(token);
}

function invitationsRef() {
  return firestore.collection(GROUP_INVITATION_COLLECTION_ID);
}

async function toEntry(
  token: string,
  data: GroupInvitationDoc,
): Promise<GroupInvitationEntry> {
  return {
    token,
    url: `${await getBaseUrl()}${INVITATION_PATH_PREFIX}${token}`,
    ...(data.email ? { email: data.email } : {}),
    multiUse: data.multiUse,
    createdAt: data.createdAt,
    createdByName: data.createdByName,
    expiresAt: data.expiresAt,
    acceptedCount: data.acceptedUids.length,
    status: invitationStatus(data, Date.now()),
  };
}

export async function readInvitation(
  token: unknown,
): Promise<GroupInvitationDoc | undefined> {
  if (!isInvitationToken(token)) return undefined;
  const snapshot = await invitationsRef().doc(token).get();
  return snapshot.exists ? (snapshot.data() as GroupInvitationDoc) : undefined;
}

export async function listInvitations(
  groupId: string,
): Promise<GroupInvitationEntry[]> {
  const now = Date.now();
  const { docs } = await invitationsRef().where('groupId', '==', groupId).get();
  const kept = [];
  for (const doc of docs) {
    const data = doc.data() as GroupInvitationDoc;
    if (data.expiresAt + KEEP_FINISHED_MS < now) await doc.ref.delete();
    else kept.push(await toEntry(doc.id, data));
  }
  return kept.sort((a, b) => b.createdAt - a.createdAt);
}

export interface NewInvitation {
  groupId: string;
  email?: string;
  multiUse: boolean;
  expiresAt: number;
  createdBy: string;
  createdByName: string;
}

export async function createInvitation(
  invitation: NewInvitation,
): Promise<GroupInvitationEntry> {
  const { email, ...rest } = invitation;
  const data: GroupInvitationDoc = {
    ...rest,
    ...(email ? { email } : {}),
    createdAt: Date.now(),
    acceptedUids: [],
    pendingUids: [],
  };
  const token = generateShareToken();
  await invitationsRef().doc(token).set(data);
  return toEntry(token, data);
}

/** Inviting the same address again replaces the open invitation. */
export async function deleteOpenEmailInvitations(
  groupId: string,
  email: string,
): Promise<void> {
  const { docs } = await invitationsRef().where('email', '==', email).get();
  await Promise.all(
    docs
      .filter((doc) => {
        const data = doc.data() as GroupInvitationDoc;
        return data.groupId === groupId && data.acceptedUids.length === 0;
      })
      .map((doc) => doc.ref.delete()),
  );
}

export async function deleteInvitation(token: string): Promise<void> {
  await invitationsRef().doc(token).delete();
}

/** Never throws: without the mail there is still the link to pass on. */
export async function sendInvitationMail(
  entry: GroupInvitationEntry,
  groupName: string,
): Promise<boolean> {
  const from = mailSender();
  if (!from || !entry.email) return false;
  try {
    await sendRawMail(
      buildMailMessage({
        from,
        to: entry.email,
        subject: `Einladung in die Gruppe ${groupName} der Einsatzkarte`,
        body: [
          'Hallo,',
          '',
          `${entry.createdByName || 'Ein Gruppen-Admin'} lädt dich in die Gruppe „${groupName}“ der Einsatzkarte ein.`,
          '',
          'Einladung öffnen und beitreten:',
          entry.url,
          '',
          `Melde dich dort mit ${entry.email} an oder registriere dich mit dieser Adresse. Die Einladung gilt bis ${new Date(entry.expiresAt).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' })}.`,
          '',
          'Du kennst den Absender nicht? Dann brauchst du nichts zu tun.',
        ].join('\r\n'),
      }),
    );
    return true;
  } catch (err) {
    console.error('group invitation mail failed', err);
    return false;
  }
}

export async function previewInvitation(
  token: string,
  data: GroupInvitationDoc,
): Promise<InvitationPreview | undefined> {
  const groups = await getGroups();
  const nameOf = (id: string) => groups.find((group) => group.id === id)?.name;
  const groupName = nameOf(data.groupId);
  if (groupName === undefined) return undefined;
  return {
    token,
    status: invitationStatus(data, Date.now()),
    groupName: groupName || data.groupId,
    parentGroupNames: ancestorGroupIds(data.groupId, groups).map(
      (id) => nameOf(id) || id,
    ),
    invitedByName: data.createdByName,
    personal: !!data.email,
  };
}

/**
 * Open invitations for the address of this account. Only for a confirmed
 * address: anybody can register with any.
 */
export async function invitationsForUser(uid: string): Promise<InvitationPreview[]> {
  const account = await firebaseAuth.getUser(uid);
  const email = normalizeInvitationEmail(account.email);
  if (!email || !account.emailVerified) return [];

  const { docs } = await invitationsRef().where('email', '==', email).get();
  const now = Date.now();
  const open = docs
    .map((doc) => ({ token: doc.id, data: doc.data() as GroupInvitationDoc }))
    .filter(({ data }) => invitationStatus(data, now) === 'active');
  if (open.length === 0) return [];
  const previews = await Promise.all(
    open.map(({ token, data }) => previewInvitation(token, data)),
  );
  return previews.filter((preview) => preview !== undefined);
}

/**
 * Accepts an invitation: approves a new account and adds it to the group and
 * all groups above.
 *
 * The invitation is used up in a transaction, the membership follows with
 * `writeUserRoles()`, which has its own. `pendingUids` lets the same account
 * finish when that second step failed.
 */
export async function acceptInvitation(
  token: unknown,
  uid: string,
): Promise<AcceptInvitationResult> {
  if (!isInvitationToken(token)) return { success: false, error: 'unknown' };
  const account = await firebaseAuth.getUser(uid);
  const groups = await getGroups();
  const invitationRef = invitationsRef().doc(token);
  const userRef = firestore.collection(USER_COLLECTION_ID).doc(uid);

  type Outcome =
    | { error: AcceptInvitationError }
    | { groupId: string; groupName: string; user?: FirebaseUserInfo };

  const outcome = await firestore.runTransaction<Outcome>(async (tx) => {
    const invitation = (await tx.get(invitationRef)).data() as
      | GroupInvitationDoc
      | undefined;
    const user = (await tx.get(userRef)).data() as FirebaseUserInfo | undefined;
    const group = groups.find((g) => g.id === invitation?.groupId);
    if (!invitation || !group) return { error: 'unknown' };
    const { groupId } = invitation;
    const groupName = group.name || groupId;

    if (
      invitation.email &&
      invitation.email !== normalizeInvitationEmail(account.email)
    ) {
      return { error: 'wrongEmail' };
    }
    if (user) {
      if (isLinkUser(user)) return { error: 'guest' };
      // An admin decided against this account; an invitation does not undo it.
      // A document without the field never had a decision.
      if (user.authorized !== undefined && !isTruthy(user.authorized)) {
        return { error: 'blocked' };
      }
      if (awaitsKostenersatzChoice(user)) return { error: 'notMigrated' };
    }

    const retry = invitation.pendingUids.includes(uid);
    if (!retry) {
      const isMember =
        !!user &&
        isTruthy(user.authorized) &&
        Object.prototype.hasOwnProperty.call(effectiveGroupRoles(user), groupId);
      if (isMember) return { groupId, groupName };
      const status = invitationStatus(invitation, Date.now());
      if (status !== 'active') return { error: status };
      // Someone removed from the group does not return with the old link.
      if (invitation.acceptedUids.includes(uid)) return { error: 'used' };
      tx.update(invitationRef, {
        acceptedUids: FieldValue.arrayUnion(uid),
        pendingUids: FieldValue.arrayUnion(uid),
      });
    }

    if (user) {
      if (user.authorized === undefined) tx.update(userRef, { authorized: true });
      return { groupId, groupName, user };
    }
    const created = {
      displayName: account.displayName || '',
      email: account.email || '',
      authorized: true,
      isAdmin: false,
      groupRoles: {},
    };
    tx.set(userRef, created);
    return { groupId, groupName, user: created };
  });

  if ('error' in outcome) return { success: false, error: outcome.error };
  const { groupId, groupName, user } = outcome;
  if (!user) return { success: true, groupName, alreadyMember: true };

  // Sets the claims as well, from the document approved above.
  await addGroupMember(uid, groupId, user, groups);
  await invitationRef.update({ pendingUids: FieldValue.arrayRemove(uid) });
  userSessionCache.invalidate(uid);
  return { success: true, groupName, alreadyMember: false };
}

/** Only an invitation for one address can be declined, and only by its owner. */
export async function declineInvitation(token: unknown, uid: string): Promise<boolean> {
  const invitation = await readInvitation(token);
  if (!invitation?.email) return false;
  const account = await firebaseAuth.getUser(uid);
  if (invitation.email !== normalizeInvitationEmail(account.email)) return false;
  if (invitationStatus(invitation, Date.now()) !== 'active') return false;
  await invitationsRef()
    .doc(token as string)
    .update({ declinedAt: Date.now() });
  return true;
}
