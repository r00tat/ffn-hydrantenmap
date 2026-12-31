import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  permission: vi.fn(),
  verifyIdToken: vi.fn(),
  create: vi.fn(),
  replaceOpen: vi.fn(),
  read: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
  sendMail: vi.fn(),
  accept: vi.fn(),
}));

vi.mock('../auth', () => ({
  actionPermissionRequired: (groupId: string, perm: string) => mocks.permission(groupId, perm),
}));
vi.mock('../../server/firebase/admin', () => ({
  firebaseAuth: { verifyIdToken: mocks.verifyIdToken },
}));
vi.mock('./groupHelpers', () => ({
  getGroups: async () => [{ id: 'wehr', name: 'FF Musterdorf' }],
}));
vi.mock('../../server/groups/groupInvitations', () => ({
  createInvitation: mocks.create,
  deleteOpenEmailInvitations: mocks.replaceOpen,
  readInvitation: mocks.read,
  deleteInvitation: mocks.remove,
  listInvitations: mocks.list,
  sendInvitationMail: mocks.sendMail,
  acceptInvitation: mocks.accept,
  declineInvitation: vi.fn(),
  invitationsForUser: vi.fn(),
  previewInvitation: vi.fn(),
}));

const {
  acceptInvitationAction,
  createInvitationLinkAction,
  deleteInvitationAction,
  inviteByEmailAction,
  listInvitationsAction,
} = await import('./invitationActions');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.permission.mockResolvedValue({ user: { id: 'admin', name: 'Anna Muster' } });
  mocks.create.mockImplementation(async (data: object) => ({ token: 't', ...data }));
  mocks.sendMail.mockResolvedValue(true);
});

describe('permission', () => {
  it.each([
    ['list', () => listInvitationsAction('wehr')],
    ['mail', () => inviteByEmailAction('wehr', 'max@example.org')],
    ['link', () => createInvitationLinkAction('wehr', { validityDays: 7, multiUse: false })],
    ['delete', () => deleteInvitationAction('wehr', 't')],
  ])('%s needs rollen.assign in the group', async (_name, call) => {
    mocks.permission.mockRejectedValue(new Error('forbidden'));
    await expect(call()).rejects.toThrow('forbidden');
    expect(mocks.permission).toHaveBeenCalledWith('wehr', 'rollen.assign');
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});

describe('inviteByEmailAction', () => {
  it('replaces an open invitation and sends the mail', async () => {
    const result = await inviteByEmailAction('wehr', ' Max@Example.org ');
    expect(result).toMatchObject({ success: true, mailSent: true });
    expect(mocks.replaceOpen).toHaveBeenCalledWith('wehr', 'max@example.org');
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'max@example.org', multiUse: false, createdBy: 'admin' }),
    );
  });

  it.each(['max', 'max@', 'a@b.at\r\nBcc: x@y.at', ''])('needs a full address: %s', async (value) => {
    expect(await inviteByEmailAction('wehr', value)).toEqual({
      success: false,
      error: 'invalidEmail',
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

describe('createInvitationLinkAction', () => {
  it('rejects a validity that is not offered', async () => {
    await expect(
      createInvitationLinkAction('wehr', { validityDays: 9999 as 30, multiUse: true }),
    ).rejects.toThrow();
  });
});

describe('deleteInvitationAction', () => {
  it('leaves invitations of other groups alone', async () => {
    mocks.read.mockResolvedValue({ groupId: 'other' });
    await deleteInvitationAction('wehr', 't');
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});

describe('acceptInvitationAction', () => {
  it('takes the account from the verified token', async () => {
    mocks.verifyIdToken.mockResolvedValue({ sub: 'u1' });
    await acceptInvitationAction('t', 'id-token');
    expect(mocks.verifyIdToken).toHaveBeenCalledWith('id-token', true);
    expect(mocks.accept).toHaveBeenCalledWith('t', 'u1');

    mocks.verifyIdToken.mockRejectedValue(new Error('revoked'));
    await expect(acceptInvitationAction('t', 'bad')).rejects.toThrow('revoked');
  });
});
