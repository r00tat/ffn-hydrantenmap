import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const {
  permissionMock,
  createUserMock,
  updateUserMock,
  deleteUserMock,
  revokeMock,
  setClaimsMock,
  linkSetMock,
  linkGetMock,
  linkUpdateMock,
  linkDeleteMock,
  userSetMock,
  userDeleteMock,
  whereGetMock,
} = vi.hoisted(() => ({
  permissionMock: vi.fn(async (_groupId: string, _perm: string) => ({
    user: { id: 'admin-uid', name: 'Paul' },
  })),
  createUserMock: vi.fn(async (_data: unknown) => ({ uid: 'monitor-uid' })),
  updateUserMock: vi.fn(async (_uid: string, _data: unknown) => undefined),
  deleteUserMock: vi.fn(async (_uid: string) => undefined),
  revokeMock: vi.fn(async (_uid: string) => undefined),
  setClaimsMock: vi.fn(async (_uid: string, _claims: unknown) => ({})),
  linkSetMock: vi.fn(async (_data: Record<string, unknown>) => undefined),
  linkGetMock: vi.fn(),
  linkUpdateMock: vi.fn(async (_data: Record<string, unknown>) => undefined),
  linkDeleteMock: vi.fn(async () => undefined),
  userSetMock: vi.fn(async (_data: unknown, _o?: unknown) => undefined),
  userDeleteMock: vi.fn(async () => undefined),
  whereGetMock: vi.fn(async () => ({ docs: [] as unknown[] })),
}));

vi.mock('../auth', () => ({ actionPermissionRequired: permissionMock }));
vi.mock('../../server/auth/baseUrl', () => ({
  getBaseUrl: async () => 'https://karte.example.at',
}));
vi.mock('../api/users/[uid]/updateUser', () => ({
  setCustomClaimsForUser: setClaimsMock,
}));
vi.mock('../../server/auth/userSessionCache', () => ({
  userSessionCache: { invalidate: vi.fn() },
}));
vi.mock('../../server/fahrtenbuchShare/shareToken', () => ({
  generateShareToken: () => 'T'.repeat(32),
  generateShareLinkId: () => 'abc123',
}));
vi.mock('../../server/firebase/admin', () => ({
  firebaseAuth: {
    createUser: createUserMock,
    updateUser: updateUserMock,
    deleteUser: deleteUserMock,
    revokeRefreshTokens: revokeMock,
  },
  firestore: {
    collection: (name: string) =>
      name === 'monitorLink'
        ? {
            doc: () => ({
              set: linkSetMock,
              get: linkGetMock,
              update: linkUpdateMock,
              delete: linkDeleteMock,
            }),
            where: () => ({ get: whereGetMock }),
          }
        : { doc: () => ({ set: userSetMock, delete: userDeleteMock }) },
  },
}));

const {
  createMonitorLink,
  deleteMonitorLink,
  listMonitorLinks,
  updateMonitorLink,
} = await import('./monitorLinks');

const storedLink = {
  groupId: 'ffnd',
  name: 'Halle',
  monitorUid: 'monitor-uid',
  disabled: false,
  createdAt: 1,
  createdBy: 'admin-uid',
  config: { view: 'map' },
};

beforeEach(() => {
  vi.clearAllMocks();
  linkGetMock.mockResolvedValue({ exists: true, data: () => storedLink });
});

describe('createMonitorLink', () => {
  it('verlangt gruppe.manage und legt Monitor-Benutzer und Link an', async () => {
    const result = await createMonitorLink('ffnd', {
      name: '  Halle links ',
      config: { view: 'details', map: { baseLayer: 'gibtsnicht' } },
    });

    expect(permissionMock).toHaveBeenCalledWith('ffnd', 'gruppe.manage');
    expect(result.url).toBe(`https://karte.example.at/monitor/${'T'.repeat(32)}`);
    const [linkData] = linkSetMock.mock.calls[0];
    expect(linkData).toMatchObject({
      groupId: 'ffnd',
      name: 'Halle links',
      monitorUid: 'monitor-uid',
      disabled: false,
    });
    expect((linkData.config as { view: string }).view).toBe('details');
    expect(
      (linkData.config as { map: { baseLayer: string } }).map.baseLayer,
    ).toBe('basemap_hdpi');
    // Der Monitor-Benutzer hat keine Gruppe und kein Schreibrecht.
    expect(userSetMock.mock.calls[0][0]).toMatchObject({
      authorized: true,
      groups: ['allUsers'],
      isAdmin: false,
      monitorLinkId: 'abc123',
    });
  });

  it('lehnt einen leeren Namen ab', async () => {
    await expect(
      createMonitorLink('ffnd', { name: '  ', config: {} }),
    ).rejects.toThrow();
    expect(createUserMock).not.toHaveBeenCalled();
  });
});

describe('updateMonitorLink', () => {
  it('prüft das Recht in der Gruppe des Links, nicht in einer übergebenen', async () => {
    await updateMonitorLink('T'.repeat(32), { name: 'Neu' });
    expect(permissionMock).toHaveBeenCalledWith('ffnd', 'gruppe.manage');
    expect(linkUpdateMock.mock.calls[0][0]).toMatchObject({ name: 'Neu' });
  });

  it('sperrt beim Deaktivieren auch den Monitor-Benutzer', async () => {
    await updateMonitorLink('T'.repeat(32), { disabled: true });
    expect(updateUserMock).toHaveBeenCalledWith('monitor-uid', {
      disabled: true,
    });
    expect(revokeMock).toHaveBeenCalledWith('monitor-uid');
    expect(linkUpdateMock.mock.calls[0][0]).toMatchObject({
      disabled: true,
      grantedFirecallId: null,
    });
  });

  it('wirft bei einem unbekannten Link', async () => {
    linkGetMock.mockResolvedValue({ exists: false, data: () => undefined });
    await expect(
      updateMonitorLink('T'.repeat(32), { name: 'x' }),
    ).rejects.toThrow();
  });
});

describe('deleteMonitorLink', () => {
  it('löscht Link, Benutzerdokument und Auth-Benutzer', async () => {
    await deleteMonitorLink('T'.repeat(32));
    expect(linkDeleteMock).toHaveBeenCalled();
    expect(userDeleteMock).toHaveBeenCalled();
    expect(deleteUserMock).toHaveBeenCalledWith('monitor-uid');
  });
});

describe('listMonitorLinks', () => {
  it('liefert die Links der Gruppe ohne Monitor-uid, neuester zuerst', async () => {
    whereGetMock.mockResolvedValue({
      docs: [
        { id: 'A'.repeat(32), data: () => ({ ...storedLink, createdAt: 1 }) },
        { id: 'B'.repeat(32), data: () => ({ ...storedLink, createdAt: 2 }) },
      ],
    });
    const links = await listMonitorLinks('ffnd');
    expect(links.map((l) => l.token)).toEqual(['B'.repeat(32), 'A'.repeat(32)]);
    expect(links[0]).not.toHaveProperty('monitorUid');
    expect(links[0].url).toBe(`https://karte.example.at/monitor/${'B'.repeat(32)}`);
  });
});
