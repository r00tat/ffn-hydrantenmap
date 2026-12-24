// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  canSignInWithApple: vi.fn(),
  hasAppleProvider: vi.fn(),
  isAppleCancellation: vi.fn(),
  linkApple: vi.fn(),
}));

vi.mock('../firebase/appleAuthAdapter', () => mocks);
vi.mock('../firebase/firebase', () => ({ auth: { currentUser: { uid: 'me' } } }));

import { renderWithIntl } from '../../test-utils/intlRender';
import AppleAccountLink from './AppleAccountLink';

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.canSignInWithApple.mockReturnValue(true);
});

describe('AppleAccountLink', () => {
  it('stays hidden where Apple sign-in is not available', () => {
    mocks.canSignInWithApple.mockReturnValue(false);
    renderWithIntl(<AppleAccountLink />);
    expect(screen.queryByText('Mit Apple anmelden')).not.toBeInTheDocument();
  });

  it('links the account', async () => {
    renderWithIntl(<AppleAccountLink />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Mit Apple verknüpfen' }),
    );
    expect(mocks.linkApple).toHaveBeenCalledWith({ uid: 'me' });
    expect(
      await screen.findByText('Dein Konto ist mit Apple verknüpft.'),
    ).toBeInTheDocument();
  });

  it('shows a failure', async () => {
    mocks.linkApple.mockRejectedValue(new Error('in use'));
    renderWithIntl(<AppleAccountLink />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Mit Apple verknüpfen' }),
    );
    expect(await screen.findByText(/Verknüpfen fehlgeschlagen/)).toBeInTheDocument();
  });
});
