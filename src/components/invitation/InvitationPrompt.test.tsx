// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InvitationPreview } from '../../common/groupInvitation';
import { renderWithIntl } from '../../test-utils/intlRender';

const { login, mine, accept, decline, offline } = vi.hoisted(() => ({
  login: vi.fn(),
  mine: vi.fn(),
  accept: vi.fn(),
  decline: vi.fn(),
  offline: vi.fn(),
}));
vi.mock('../../hooks/useFirebaseLogin', () => ({ default: () => login() }));
vi.mock('../../app/groups/invitationActions', () => ({ getMyInvitationsAction: mine }));
vi.mock('../../lib/connectivity', () => ({ isOffline: offline }));
vi.mock('../firebase/firebase', () => ({
  auth: { currentUser: { getIdToken: async () => 'id-token' } },
}));
vi.mock('./answerInvitation', () => ({
  acceptInvitation: accept,
  declineInvitation: decline,
  openAppWithNewPermissions: vi.fn(),
}));

import InvitationPrompt from './InvitationPrompt';

const preview = (token: string, groupName: string): InvitationPreview => ({
  token,
  status: 'active',
  groupName,
  parentGroupNames: [],
  invitedByName: 'Max Muster',
  personal: true,
});

beforeEach(() => {
  vi.clearAllMocks();
  offline.mockReturnValue(false);
  login.mockReturnValue({ hasFirebaseUser: true, uid: 'u1' });
  mine.mockResolvedValue([preview('t1', 'Musterdorf')]);
});

describe('InvitationPrompt', () => {
  it('asks after signing in and joins on request', async () => {
    const user = userEvent.setup();
    accept.mockResolvedValue({ success: true, groupName: 'Musterdorf', alreadyMember: false });
    renderWithIntl(<InvitationPrompt />);
    await user.click(await screen.findByRole('button', { name: 'Beitreten' }));
    expect(mine).toHaveBeenCalledWith('id-token');
    expect(accept).toHaveBeenCalledWith('t1');
    expect(await screen.findByText(/jetzt Mitglied von: Musterdorf/)).toBeInTheDocument();
  });

  it('goes on to the next invitation after declining', async () => {
    const user = userEvent.setup();
    mine.mockResolvedValue([preview('t1', 'Musterdorf'), preview('t2', 'Beispielstadt')]);
    renderWithIntl(<InvitationPrompt />);
    await user.click(await screen.findByRole('button', { name: 'Ablehnen' }));
    expect(decline).toHaveBeenCalledWith('t1');
    expect(await screen.findByText(/Beispielstadt/)).toBeInTheDocument();
  });

  it('leaves the invitation open with "later"', async () => {
    const user = userEvent.setup();
    renderWithIntl(<InvitationPrompt />);
    await user.click(await screen.findByRole('button', { name: 'Später' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(accept).not.toHaveBeenCalled();
    expect(decline).not.toHaveBeenCalled();
  });

  it('does not ask guests of a firecall, offline or signed out', () => {
    login.mockReturnValue({ hasFirebaseUser: true, uid: 'u1', firecall: 'f1' });
    renderWithIntl(<InvitationPrompt />).unmount();
    login.mockReturnValue({ hasFirebaseUser: false, uid: 'u1' });
    renderWithIntl(<InvitationPrompt />).unmount();
    login.mockReturnValue({ hasFirebaseUser: true, uid: 'u1' });
    offline.mockReturnValue(true);
    renderWithIntl(<InvitationPrompt />);
    expect(mine).not.toHaveBeenCalled();
  });
});
