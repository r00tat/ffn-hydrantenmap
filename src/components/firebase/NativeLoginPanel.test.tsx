// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  canSignInWithApple: vi.fn(),
  isAppleCancellation: vi.fn(),
  signInWithApple: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'ios' } }));
vi.mock('./appleAuthAdapter', () => mocks);
vi.mock('./googleAuthAdapter', () => ({ signInWithGoogle: vi.fn() }));
vi.mock('./firebase', () => ({ auth: {} }));

import { renderWithIntl } from '../../test-utils/intlRender';
import NativeLoginPanel from './NativeLoginPanel';

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.canSignInWithApple.mockReturnValue(true);
});

const clickApple = () =>
  userEvent.click(screen.getByRole('button', { name: 'Mit Apple anmelden' }));

describe('NativeLoginPanel', () => {
  it('offers only Google in builds without Apple sign-in', () => {
    mocks.canSignInWithApple.mockReturnValue(false);
    renderWithIntl(<NativeLoginPanel />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /iOS Login/ })).toBeInTheDocument();
  });

  it('signs in with Apple', async () => {
    renderWithIntl(<NativeLoginPanel />);
    await clickApple();
    expect(mocks.signInWithApple).toHaveBeenCalledOnce();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows no error when the user closes the dialog', async () => {
    mocks.signInWithApple.mockRejectedValue(new Error('canceled'));
    mocks.isAppleCancellation.mockReturnValue(true);
    renderWithIntl(<NativeLoginPanel />);
    await clickApple();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('points to linking when the address already has an account', async () => {
    mocks.signInWithApple.mockRejectedValue(
      Object.assign(new Error('x'), {
        code: 'auth/account-exists-with-different-credential',
      }),
    );
    renderWithIntl(<NativeLoginPanel />);
    await clickApple();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'verknüpfe Apple dann in deinem Profil',
    );
  });
});
