import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

type Data = Record<string, unknown>;

const { store, accounts, changeUserRolesMock, sendMock } = vi.hoisted(() => ({
  store: { user: {}, groupInvitation: {} } as Record<string, Record<string, Data>>,
  accounts: {} as Record<string, Data>,
  changeUserRolesMock: vi.fn(),
  sendMock: vi.fn(),
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    arrayUnion: (value: string) => ({ union: value }),
    arrayRemove: (value: string) => ({ remove: value }),
  },
}));

vi.mock('../firebase/admin', () => {
  const update = (col: string, id: string, changes: Data) => {
    const doc = store[col][id];
    for (const [key, value] of Object.entries(changes)) {
      const op = value as { union?: string; remove?: string };
      const list = (doc[key] as string[] | undefined) ?? [];
      if (op?.union) doc[key] = [...new Set([...list, op.union])];
      else if (op?.remove) doc[key] = list.filter((v) => v !== op.remove);
      else doc[key] = value;
    }
  };
  const ref = (col: string, id: string) => ({
    id,
    get: async () => ({
      exists: id in store[col],
      data: () => (store[col][id] ? structuredClone(store[col][id]) : undefined),
    }),
    set: async (data: Data) => void (store[col][id] = structuredClone(data)),
    update: async (changes: Data) => update(col, id, changes),
    delete: async () => void delete store[col][id],
  });
  type Ref = ReturnType<typeof ref>;
  return {
    firebaseAuth: { getUser: async (uid: string) => ({ uid, ...accounts[uid] }) },
    firestore: {
      collection: (col: string) => ({
        doc: (id: string) => ref(col, id),
        where: (field: string, _op: string, value: unknown) => ({
          get: async () => ({
            docs: Object.entries(store[col])
              .filter(([, data]) => data[field] === value)
              .map(([id, data]) => ({ id, ref: ref(col, id), data: () => data })),
          }),
        }),
      }),
      runTransaction: async (fn: (tx: unknown) => unknown) =>
        fn({
          get: (r: Ref) => r.get(),
          set: (r: Ref, data: Data) => r.set(data),
          update: (r: Ref, data: Data) => r.update(data),
        }),
    },
  };
});
vi.mock('../auth/changeUserRoles', () => ({
  changeUserRoles: (uid: string, change: { groupId: string }) =>
    changeUserRolesMock(uid, change),
}));
vi.mock('../auth/baseUrl', () => ({ getBaseUrl: async () => 'https://karte.example.org' }));
vi.mock('../mail/sendRawMail', () => ({
  mailSender: () => 'karte@example.org',
  sendRawMail: (raw: string) => sendMock(raw),
}));
vi.mock('../../app/groups/groupHelpers', () => ({
  getGroups: async () => [
    { id: 'bezirk', name: 'Bezirk' },
    { id: 'abschnitt', name: 'Abschnitt', parentId: 'bezirk' },
    { id: 'wehr', name: 'FF Musterdorf', parentId: 'abschnitt' },
  ],
}));

const {
  acceptInvitation,
  createInvitation,
  declineInvitation,
  invitationsForUser,
  listInvitations,
  sendInvitationMail,
} = await import('./groupInvitations');

const TOKEN = 'a'.repeat(32);
const FUTURE = Date.now() + 60_000;

function invite(data: Data = {}) {
  store.groupInvitation[TOKEN] = {
    groupId: 'wehr',
    multiUse: false,
    createdAt: 1,
    createdBy: 'admin',
    createdByName: 'Anna Muster',
    expiresAt: FUTURE,
    acceptedUids: [],
    pendingUids: [],
    ...data,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  store.user = {};
  store.groupInvitation = {};
  for (const key of Object.keys(accounts)) delete accounts[key];
  accounts.u1 = { email: 'Max@example.org', displayName: 'Max Muster', emailVerified: true };
  accounts.u2 = { email: 'other@example.org', emailVerified: true };
  changeUserRolesMock.mockImplementation(async (uid: string, { groupId }: { groupId: string }) => {
    const user = store.user[uid];
    user.groupRoles = { ...(user.groupRoles as Data), [groupId]: [] };
    return user.groupRoles;
  });
  sendMock.mockResolvedValue(undefined);
});

describe('acceptInvitation', () => {
  it('approves a new account and adds it to the group and all parents', async () => {
    invite();
    expect(await acceptInvitation(TOKEN, 'u1')).toEqual({
      success: true,
      groupName: 'FF Musterdorf',
      alreadyMember: false,
    });
    expect(store.user.u1).toMatchObject({
      authorized: true,
      isAdmin: false,
      displayName: 'Max Muster',
      groupRoles: { wehr: [], abschnitt: [], bezirk: [] },
    });
    expect(store.groupInvitation[TOKEN]).toMatchObject({
      acceptedUids: ['u1'],
      pendingUids: [],
    });
  });

  it('keeps the roles in a parent group the user already belongs to', async () => {
    invite();
    store.user.u1 = { authorized: true, groupRoles: { bezirk: ['gruppenadmin'] } };
    await acceptInvitation(TOKEN, 'u1');
    expect(changeUserRolesMock.mock.calls.map(([, c]) => c.groupId)).toEqual([
      'wehr',
      'abschnitt',
    ]);
    expect(store.user.u1.groupRoles).toMatchObject({ bezirk: ['gruppenadmin'] });
  });

  it('is used up by the first person, a link for several is not', async () => {
    invite();
    await acceptInvitation(TOKEN, 'u1');
    expect(await acceptInvitation(TOKEN, 'u2')).toEqual({ success: false, error: 'used' });

    invite({ multiUse: true });
    store.user = {};
    await acceptInvitation(TOKEN, 'u1');
    expect(await acceptInvitation(TOKEN, 'u2')).toMatchObject({ success: true });
  });

  it('does not let someone return who was removed from the group', async () => {
    invite({ multiUse: true, acceptedUids: ['u1'] });
    store.user.u1 = { authorized: true, groupRoles: {} };
    expect(await acceptInvitation(TOKEN, 'u1')).toEqual({ success: false, error: 'used' });
  });

  it('can be finished when writing the membership failed', async () => {
    invite();
    changeUserRolesMock.mockRejectedValueOnce(new Error('unavailable'));
    await expect(acceptInvitation(TOKEN, 'u1')).rejects.toThrow('unavailable');
    expect(await acceptInvitation(TOKEN, 'u1')).toMatchObject({ success: true });
    expect(store.user.u1.groupRoles).toHaveProperty('wehr');
  });

  it('does not use up the invitation for a member', async () => {
    invite();
    store.user.u1 = { authorized: true, groupRoles: { wehr: ['geraetemeister'] } };
    expect(await acceptInvitation(TOKEN, 'u1')).toMatchObject({ alreadyMember: true });
    expect(store.groupInvitation[TOKEN].acceptedUids).toEqual([]);
    expect(changeUserRolesMock).not.toHaveBeenCalled();
  });

  it.each([
    ['unknown', undefined, undefined],
    ['expired', { expiresAt: 1 }, undefined],
    ['declined', { declinedAt: 1 }, undefined],
    ['wrongEmail', { email: 'someone@example.org' }, undefined],
    ['blocked', {}, { authorized: false }],
    ['guest', {}, { authorized: true, firecall: 'fc1' }],
    ['guest', {}, { authorized: true, monitorLinkId: 'm1' }],
    ['notMigrated', {}, { authorized: true, groups: ['kostenersatz'] }],
    ['unknown', { groupId: 'deleted' }, undefined],
  ])('refuses: %s', async (error, invitation, user) => {
    if (invitation) invite(invitation);
    if (user) store.user.u1 = user as Data;
    const before = structuredClone(store);
    expect(await acceptInvitation(TOKEN, 'u1')).toEqual({ success: false, error });
    expect(store).toEqual(before);
    expect(changeUserRolesMock).not.toHaveBeenCalled();
  });

  it('compares the address without case', async () => {
    invite({ email: 'max@example.org' });
    expect(await acceptInvitation(TOKEN, 'u1')).toMatchObject({ success: true });
  });
});

describe('invitationsForUser', () => {
  it('finds open invitations and names the parents', async () => {
    invite({ email: 'max@example.org' });
    expect(await invitationsForUser('u1')).toEqual([
      {
        token: TOKEN,
        status: 'active',
        groupName: 'FF Musterdorf',
        parentGroupNames: ['Abschnitt', 'Bezirk'],
        invitedByName: 'Anna Muster',
        personal: true,
      },
    ]);
    expect(await invitationsForUser('u2')).toEqual([]);
  });

  it('shows nothing for an unconfirmed address', async () => {
    invite({ email: 'max@example.org' });
    accounts.u1.emailVerified = false;
    expect(await invitationsForUser('u1')).toEqual([]);
  });
});

describe('declineInvitation', () => {
  it('works only for the owner of the address', async () => {
    invite({ email: 'max@example.org' });
    expect(await declineInvitation(TOKEN, 'u2')).toBe(false);
    expect(await declineInvitation(TOKEN, 'u1')).toBe(true);
    expect(await acceptInvitation(TOKEN, 'u1')).toEqual({ success: false, error: 'declined' });
  });

  it('never ends a link for others', async () => {
    invite({ multiUse: true });
    expect(await declineInvitation(TOKEN, 'u1')).toBe(false);
  });
});

describe('listInvitations', () => {
  it('removes invitations that ended long ago', async () => {
    invite({ expiresAt: 1 });
    expect(await listInvitations('wehr')).toEqual([]);
    expect(store.groupInvitation).toEqual({});
  });
});

describe('sendInvitationMail', () => {
  const create = () =>
    createInvitation({
      groupId: 'wehr',
      email: 'max@example.org',
      multiUse: false,
      expiresAt: FUTURE,
      createdBy: 'admin',
      createdByName: 'Anna Muster',
    });

  it('sends the link to the invited address', async () => {
    const entry = await create();
    expect(await sendInvitationMail(entry, 'FF Musterdorf')).toBe(true);
    const raw = sendMock.mock.calls[0][0] as string;
    expect(raw).toContain('To: max@example.org');
    const body = Buffer.from(raw.split('base64\r\n\r\n')[1].split('\r\n')[0], 'base64').toString();
    expect(body).toContain(`https://karte.example.org/einladung/${entry.token}`);
  });

  it('reports a failure instead of throwing', async () => {
    sendMock.mockRejectedValue(new Error('down'));
    expect(await sendInvitationMail(await create(), 'FF Musterdorf')).toBe(false);
  });
});
