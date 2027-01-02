import { describe, expect, it } from 'vitest';
import {
  invitationExpiry,
  invitationStatus,
  normalizeInvitationEmail,
} from './groupInvitation';

const base = { expiresAt: 100, multiUse: false, acceptedUids: [] as string[] };

describe('invitationStatus', () => {
  it('is active until it expires', () => {
    expect(invitationStatus(base, 99)).toBe('active');
    expect(invitationStatus(base, 100)).toBe('expired');
  });

  it('is used up by the first person unless it is for several', () => {
    const accepted = { ...base, acceptedUids: ['u1'] };
    expect(invitationStatus(accepted, 0)).toBe('used');
    expect(invitationStatus({ ...accepted, multiUse: true }, 0)).toBe('active');
  });

  it('stays declined', () => {
    expect(invitationStatus({ ...base, declinedAt: 1 }, 2)).toBe('declined');
  });
});

describe('invitationExpiry', () => {
  it('accepts the offered durations only', () => {
    expect(invitationExpiry(1, 0)).toBe(24 * 60 * 60 * 1000);
    expect(() => invitationExpiry(3650, 0)).toThrow();
    expect(() => invitationExpiry(Number.NaN, 0)).toThrow();
  });
});

describe('normalizeInvitationEmail', () => {
  it('trims and lowers the address', () => {
    expect(normalizeInvitationEmail('  Max@Example.ORG ')).toBe('max@example.org');
    expect(normalizeInvitationEmail(undefined)).toBe('');
  });
});
