import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('../firebase/admin', () => ({ firebaseAuth: { getUser } }));

import { hasVerifiedInternalEmail } from './verifiedInternalEmail';

describe('hasVerifiedInternalEmail', () => {
  beforeEach(() => {
    getUser.mockReset();
  });

  it.each([
    ['neu@ff-neusiedlamsee.at', true, true],
    ['neu@ffnd.at', true, true],
    ['neu@ffnd.at', false, false],
    ['neu@example.com', true, false],
    [undefined, false, false],
  ])('%s, verified %s: %s', async (email, emailVerified, expected) => {
    getUser.mockResolvedValue({ email, emailVerified });
    expect(await hasVerifiedInternalEmail('u1', 'neu@ffnd.at')).toBe(expected);
  });

  it('does not ask Firebase about external addresses', async () => {
    expect(await hasVerifiedInternalEmail('u1', 'x@example.com')).toBe(false);
    expect(await hasVerifiedInternalEmail('u1', undefined)).toBe(false);
    expect(getUser).not.toHaveBeenCalled();
  });

  it('fails when the account is unknown', async () => {
    getUser.mockRejectedValue(new Error('auth/user-not-found'));
    await expect(hasVerifiedInternalEmail('u1', 'x@ffnd.at')).rejects.toThrow();
  });
});
