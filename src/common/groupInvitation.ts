/**
 * Invitation into a group, by mail address or by link (docs/berechtigungen.md,
 * "Einladungen"). The document id is the secret token of the link.
 */

export const GROUP_INVITATION_COLLECTION_ID = 'groupInvitation';

/** Path of the page behind the link; also used by the public route check. */
export const INVITATION_PATH_PREFIX = '/einladung/';

export const INVITATION_VALIDITY_DAYS = [1, 7, 30] as const;
export type InvitationValidityDays = (typeof INVITATION_VALIDITY_DAYS)[number];
export const EMAIL_INVITATION_VALIDITY_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface GroupInvitationDoc {
  groupId: string;
  /** Lower case. Set: only an account with this address may accept. */
  email?: string;
  /** Link for several people; otherwise the first one uses it up. */
  multiUse: boolean;
  createdAt: number;
  createdBy: string;
  createdByName: string;
  expiresAt: number;
  /** Everybody who accepted. Nobody can use the same invitation twice. */
  acceptedUids: string[];
  /** Accepted, but the membership is not written yet: may try again. */
  pendingUids: string[];
  declinedAt?: number;
}

export type InvitationStatus = 'active' | 'used' | 'declined' | 'expired';

export function invitationStatus(
  invitation: Pick<
    GroupInvitationDoc,
    'expiresAt' | 'multiUse' | 'acceptedUids' | 'declinedAt'
  >,
  now: number,
): InvitationStatus {
  if (invitation.declinedAt) return 'declined';
  if (!invitation.multiUse && invitation.acceptedUids.length > 0) return 'used';
  return invitation.expiresAt > now ? 'active' : 'expired';
}

export function invitationExpiry(days: number, now: number): number {
  if (!(INVITATION_VALIDITY_DAYS as readonly number[]).includes(days)) {
    throw new Error(`invalid validity: ${days}`);
  }
  return now + days * DAY_MS;
}

export function normalizeInvitationEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/** What the group admin sees in the list. */
export interface GroupInvitationEntry {
  token: string;
  url: string;
  email?: string;
  multiUse: boolean;
  createdAt: number;
  createdByName: string;
  expiresAt: number;
  acceptedCount: number;
  status: InvitationStatus;
}

/** What the invited person sees before accepting. */
export interface InvitationPreview {
  token: string;
  status: InvitationStatus;
  groupName: string;
  /** The groups above, which come with the membership; the next one first. */
  parentGroupNames: string[];
  invitedByName: string;
  /** Meant for one mail address. */
  personal: boolean;
}

export type AcceptInvitationError =
  | 'unknown'
  | 'expired'
  | 'used'
  | 'declined'
  | 'wrongEmail'
  | 'blocked'
  | 'guest'
  | 'notMigrated';

export type AcceptInvitationResult =
  | { success: true; groupName: string; alreadyMember: boolean }
  | { success: false; error: AcceptInvitationError };
