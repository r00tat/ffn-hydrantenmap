// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InvitationPreview } from '../../common/groupInvitation';
import { renderWithIntl } from '../../test-utils/intlRender';

const { login, getInvitation, accept, openApp } = vi.hoisted(() => ({
  login: vi.fn(),
  getInvitation: vi.fn(),
  accept: vi.fn(),
  openApp: vi.fn(),
}));
vi.mock('../../hooks/useFirebaseLogin', () => ({ default: () => login() }));
vi.mock('../../app/groups/invitationActions', () => ({
  getInvitationAction: getInvitation,
}));
vi.mock('./answerInvitation', () => ({
  acceptInvitation: accept,
  openAppWithNewPermissions: openApp,
}));
vi.mock('../pages/LoginUi', () => ({ default: () => <div>login form</div> }));

import InvitationPage from './InvitationPage';

const PREVIEW: InvitationPreview = {
  token: 'tok',
  status: 'active',
  groupName: 'Musterdorf',
  parentGroupNames: ['Abschnitt Nord'],
  invitedByName: 'Max Muster',
  personal: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  login.mockReturnValue({ isSignedIn: true, hasFirebaseUser: true, email: 'anna@example.org' });
  getInvitation.mockResolvedValue(PREVIEW);
});

describe('InvitationPage', () => {
  it('offers the login first and names the groups', async () => {
    login.mockReturnValue({ isSignedIn: false, hasFirebaseUser: false });
    renderWithIntl(<InvitationPage token="tok" />);
    expect(await screen.findByText(/Max Muster lädt dich/)).toBeInTheDocument();
    expect(screen.getByText(/Abschnitt Nord/)).toBeInTheDocument();
    expect(screen.getByText('login form')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Beitreten' })).toBeNull();
  });

  it('joins only after the click and then opens the app anew', async () => {
    const user = userEvent.setup();
    accept.mockResolvedValue({ success: true, groupName: 'Musterdorf', alreadyMember: false });
    renderWithIntl(<InvitationPage token="tok" />);
    const join = await screen.findByRole('button', { name: 'Beitreten' });
    expect(accept).not.toHaveBeenCalled();
    await user.click(join);
    expect(accept).toHaveBeenCalledWith('tok');
    await user.click(await screen.findByRole('button', { name: 'Einsatzkarte öffnen' }));
    expect(openApp).toHaveBeenCalled();
  });

  it('explains why joining was refused', async () => {
    const user = userEvent.setup();
    accept.mockResolvedValue({ success: false, error: 'wrongEmail' });
    renderWithIntl(<InvitationPage token="tok" />);
    await user.click(await screen.findByRole('button', { name: 'Beitreten' }));
    expect(await screen.findByText(/andere E-Mail-Adresse/)).toBeInTheDocument();
  });

  it('offers neither joining nor login for an expired or unknown invitation', async () => {
    login.mockReturnValue({ isSignedIn: false, hasFirebaseUser: false });
    getInvitation.mockResolvedValue({ ...PREVIEW, status: 'expired' });
    const { unmount } = renderWithIntl(<InvitationPage token="tok" />);
    expect(await screen.findByText(/abgelaufen/)).toBeInTheDocument();
    expect(screen.queryByText('login form')).toBeNull();
    unmount();

    getInvitation.mockResolvedValue(undefined);
    renderWithIntl(<InvitationPage token="nope" />);
    expect(await screen.findByText(/gibt es nicht/)).toBeInTheDocument();
  });
});
