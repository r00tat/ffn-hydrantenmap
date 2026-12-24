// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  deleteOwnAccount: vi.fn(),
  signOut: vi.fn(),
  canSignInWithApple: vi.fn(),
  hasAppleProvider: vi.fn(),
  revokeAppleAccess: vi.fn(),
  isAppleCancellation: vi.fn(),
}));

vi.mock('../../app/actions/account', () => ({
  deleteOwnAccount: mocks.deleteOwnAccount,
}));
vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({ signOut: mocks.signOut }),
}));
vi.mock('../firebase/appleAuthAdapter', () => mocks);
vi.mock('../firebase/firebase', () => ({
  auth: { currentUser: { uid: 'me', getIdToken: async () => 'id-token' } },
}));

import { renderWithIntl } from '../../test-utils/intlRender';
import DeleteAccount from './DeleteAccount';

async function confirmDeletion() {
  const user = userEvent.setup();
  renderWithIntl(<DeleteAccount />);
  await user.click(screen.getByRole('button', { name: 'Konto löschen …' }));
  const confirm = screen.getByRole('button', { name: 'Endgültig löschen' });
  expect(confirm).toBeDisabled();
  await user.type(screen.getByRole('textbox'), 'löschen');
  await user.click(confirm);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.deleteOwnAccount.mockResolvedValue({ deleted: true });
});

describe('DeleteAccount', () => {
  it('deletes after the typed confirmation and signs out', async () => {
    await confirmDeletion();
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalled());
    expect(mocks.deleteOwnAccount).toHaveBeenCalledWith('id-token');
    expect(mocks.revokeAppleAccess).not.toHaveBeenCalled();
  });

  it('explains a refusal and stays signed in', async () => {
    mocks.deleteOwnAccount.mockResolvedValue({ deleted: false, reason: 'admin' });
    await confirmDeletion();
    expect(await screen.findByText(/Administratoren können/)).toBeInTheDocument();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  describe('with Apple', () => {
    beforeEach(() => {
      mocks.canSignInWithApple.mockReturnValue(true);
      mocks.hasAppleProvider.mockReturnValue(true);
    });

    it('revokes the Apple access first', async () => {
      await confirmDeletion();
      await waitFor(() => expect(mocks.signOut).toHaveBeenCalled());
      expect(mocks.revokeAppleAccess).toHaveBeenCalledBefore(
        mocks.deleteOwnAccount,
      );
    });

    it('deletes nothing when the user closes the Apple dialog', async () => {
      mocks.revokeAppleAccess.mockRejectedValue(new Error('canceled'));
      mocks.isAppleCancellation.mockReturnValue(true);
      await confirmDeletion();
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Endgültig löschen' }),
        ).toBeEnabled(),
      );
      expect(mocks.deleteOwnAccount).not.toHaveBeenCalled();
    });

    it('deletes the account even if revoking fails', async () => {
      mocks.revokeAppleAccess.mockRejectedValue(new Error('no key'));
      await confirmDeletion();
      await waitFor(() => expect(mocks.signOut).toHaveBeenCalled());
    });
  });
});
