import { beforeEach, describe, expect, it, vi } from 'vitest';

const { verifyIdToken, deleteUserAccount } = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  deleteUserAccount: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../server/firebase/admin', () => ({
  firebaseAuth: { verifyIdToken },
}));
vi.mock('../../server/auth/deleteUserAccount', () => ({ deleteUserAccount }));

import { deleteOwnAccount } from './account';

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

describe('deleteOwnAccount', () => {
  it('deletes the account the token belongs to and checks for revocation', async () => {
    verifyIdToken.mockResolvedValue({ uid: 'me' });
    expect(await deleteOwnAccount('token')).toEqual({ deleted: true });
    expect(verifyIdToken).toHaveBeenCalledWith('token', true);
    expect(deleteUserAccount).toHaveBeenCalledExactlyOnceWith('me');
  });

  it('deletes nothing with an invalid token', async () => {
    verifyIdToken.mockRejectedValue(new Error('expired'));
    expect(await deleteOwnAccount('token')).toEqual({
      deleted: false,
      reason: 'failed',
    });
    expect(deleteUserAccount).not.toHaveBeenCalled();
  });

  it('passes on why the deletion was refused', async () => {
    verifyIdToken.mockResolvedValue({ uid: 'me' });
    deleteUserAccount.mockResolvedValue('admin');
    expect(await deleteOwnAccount('token')).toEqual({
      deleted: false,
      reason: 'admin',
    });
  });
});
