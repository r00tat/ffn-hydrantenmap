// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupInvitationEntry } from '../../common/groupInvitation';
import { renderWithIntl } from '../../test-utils/intlRender';

const { list, invite, createLink, remove } = vi.hoisted(() => ({
  list: vi.fn(),
  invite: vi.fn(),
  createLink: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('../../app/groups/invitationActions', () => ({
  listInvitationsAction: list,
  inviteByEmailAction: invite,
  createInvitationLinkAction: createLink,
  deleteInvitationAction: remove,
}));

import GroupInvitations from './GroupInvitations';

const ENTRY: GroupInvitationEntry = {
  token: 'tok',
  url: 'https://example.org/einladung/tok',
  email: 'anna@example.org',
  multiUse: false,
  createdAt: Date.UTC(2026, 0, 1),
  createdByName: 'Max Muster',
  expiresAt: Date.UTC(2026, 0, 31),
  acceptedCount: 0,
  status: 'active',
};

beforeEach(() => {
  vi.clearAllMocks();
  list.mockResolvedValue([ENTRY]);
});

describe('GroupInvitations', () => {
  it('invites by the complete address and reports a mail that was not sent', async () => {
    const user = userEvent.setup();
    invite.mockResolvedValue({ success: true, invitation: ENTRY, mailSent: false });
    renderWithIntl(<GroupInvitations groupId="g1" />);
    await screen.findByText('anna@example.org');

    const button = screen.getByRole('button', { name: 'Einladen' });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText('Vollständige E-Mail-Adresse'), 'anna@example.org');
    await user.click(button);

    expect(invite).toHaveBeenCalledWith('g1', 'anna@example.org');
    expect(await screen.findByText(/ließ sich aber nicht senden/)).toBeInTheDocument();
  });

  it('keeps an invalid address in the field', async () => {
    const user = userEvent.setup();
    invite.mockResolvedValue({ success: false, error: 'invalidEmail' });
    renderWithIntl(<GroupInvitations groupId="g1" />);
    const field = screen.getByLabelText('Vollständige E-Mail-Adresse');
    await user.type(field, 'anna{Enter}');
    expect(await screen.findByText(/gültige E-Mail-Adresse ein/)).toBeInTheDocument();
    expect(field).toHaveValue('anna');
  });

  it('creates a link for one person and 7 days unless chosen otherwise', async () => {
    const user = userEvent.setup();
    createLink.mockResolvedValue(ENTRY);
    renderWithIntl(<GroupInvitations groupId="g1" />);
    await user.click(screen.getByRole('button', { name: 'Link erstellen' }));
    expect(createLink).toHaveBeenCalledWith('g1', { validityDays: 7, multiUse: false });
    expect(await screen.findByText(/Der Link ist erstellt/)).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(ENTRY.url);
  });

  it('deletes only after confirming', async () => {
    const user = userEvent.setup();
    renderWithIntl(<GroupInvitations groupId="g1" />);
    await user.click(await screen.findByRole('button', { name: 'Einladung löschen' }));
    expect(remove).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    await user.click(
      Array.from(dialog.querySelectorAll('button')).find(
        (b) => b.textContent === 'Einladung löschen',
      )!,
    );
    await waitFor(() => expect(remove).toHaveBeenCalledWith('g1', 'tok'));
  });
});
