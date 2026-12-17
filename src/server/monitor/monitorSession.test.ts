import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const {
  linkGetMock,
  linkUpdateMock,
  callsGetMock,
  userSetMock,
  setClaimsMock,
  mintMock,
  invalidateMock,
} = vi.hoisted(() => ({
  linkGetMock: vi.fn(),
  linkUpdateMock: vi.fn(async (_data: Record<string, unknown>) => undefined),
  callsGetMock: vi.fn(),
  userSetMock: vi.fn(
    async (_data: Record<string, unknown>, _options?: unknown) => undefined,
  ),
  setClaimsMock: vi.fn(async (_uid: string, _claims: unknown) => ({})),
  mintMock: vi.fn(async (_uid: string) => ({ token: 'firebase-token' })),
  invalidateMock: vi.fn(),
}));

vi.mock('../firebase/admin', () => ({
  firestore: {
    collection: (name: string) => {
      if (name === 'monitorLink') {
        return {
          doc: () => ({ get: linkGetMock, update: linkUpdateMock }),
        };
      }
      if (name === 'groups') {
        return {
          doc: () => ({
            get: async () => ({
              data: () => ({ standort: { lat: 47.9, lng: 16.8 } }),
            }),
          }),
        };
      }
      if (name === 'user') {
        return { doc: () => ({ set: userSetMock }) };
      }
      // call
      return {
        where: () => ({
          orderBy: () => ({ limit: () => ({ get: callsGetMock }) }),
        }),
      };
    },
  },
}));

vi.mock('../../app/api/users/[uid]/updateUser', () => ({
  setCustomClaimsForUser: setClaimsMock,
}));
vi.mock('../groups/crewFunktionenStore', () => ({
  loadCrewFunktionen: async (groupId: string) => [
    { id: 'Einsatzleiter', name: 'EL', shortForm: `EL-${groupId}`, builtin: true },
  ],
}));
vi.mock('../groups/crewDisplayStore', () => ({
  loadCrewDisplayRules: async () => ({
    replacedBy: {},
    vehicles: [{ vehicleName: 'KDTFA', seats: 5 }],
  }),
}));
vi.mock('../auth/mintCustomToken', () => ({
  mintFirebaseCustomToken: mintMock,
}));
vi.mock('../auth/userSessionCache', () => ({
  userSessionCache: { invalidate: invalidateMock },
}));

const { monitorOverlayAllowed, openMonitorSessionForToken } = await import(
  './monitorSession'
);

const NOW = Date.parse('2026-12-14T12:00:00Z');
const VALID_TOKEN = 'a'.repeat(32);

function linkDoc(data: Record<string, unknown> | undefined) {
  return { exists: !!data, data: () => data };
}

const activeLink = {
  groupId: 'ffnd',
  name: 'Halle links',
  monitorUid: 'monitor-uid',
  disabled: false,
  createdAt: NOW - 1000,
  config: { view: 'details', display: { maxAgeHours: 12 } },
};

function calls(...docs: Record<string, unknown>[]) {
  return {
    docs: docs.map((d) => ({ id: d.id as string, data: () => d })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mintMock.mockResolvedValue({ token: 'firebase-token' });
});

describe('openMonitorSessionForToken', () => {
  it('lehnt einen Token in falscher Form ab, ohne Firestore zu fragen', async () => {
    const result = await openMonitorSessionForToken('../user/x', NOW);
    expect(result).toEqual({ ok: false, reason: 'notFound' });
    expect(linkGetMock).not.toHaveBeenCalled();
  });

  it('lehnt einen unbekannten Link ab', async () => {
    linkGetMock.mockResolvedValue(linkDoc(undefined));
    expect(await openMonitorSessionForToken(VALID_TOKEN, NOW)).toEqual({
      ok: false,
      reason: 'notFound',
    });
  });

  it('lehnt einen deaktivierten Link ab und prägt kein Token', async () => {
    linkGetMock.mockResolvedValue(linkDoc({ ...activeLink, disabled: true }));
    expect(await openMonitorSessionForToken(VALID_TOKEN, NOW)).toEqual({
      ok: false,
      reason: 'disabled',
    });
    expect(mintMock).not.toHaveBeenCalled();
  });

  it('macht den Monitor zum Nur-Lese-Gast des aktuellen Einsatzes', async () => {
    linkGetMock.mockResolvedValue(linkDoc(activeLink));
    callsGetMock.mockResolvedValue(
      calls(
        { id: 'alt', date: '2026-12-13T08:00:00Z', group: 'ffnd' },
        { id: 'aktuell', date: '2026-12-14T11:40:00Z', group: 'ffnd' },
      ),
    );

    const result = await openMonitorSessionForToken(VALID_TOKEN, NOW);

    expect(result).toMatchObject({
      ok: true,
      name: 'Halle links',
      groupId: 'ffnd',
      firecallId: 'aktuell',
      firebaseToken: 'firebase-token',
      monitorUid: 'monitor-uid',
      home: [47.9, 16.8],
    });
    // Kürzel und Farben der Funktionen kommen mit: Der Monitor ist kein
    // Mitglied der Gruppe und darf sie in Firestore nicht lesen.
    expect(result.ok && result.crewFunktionen[0].shortForm).toBe('EL-ffnd');
    expect(result.ok && result.crewDisplay?.vehicles).toEqual([{ vehicleName: 'KDTFA', seats: 5 }]);
    expect(result.ok && result.config.view).toBe('details');
    const [userData] = userSetMock.mock.calls[0];
    expect(userData).toMatchObject({
      authorized: true,
      firecall: 'aktuell',
      firecallWrite: false,
    });
    expect(userData.firecallExpiresAt).toBeGreaterThan(NOW);
    expect(setClaimsMock).toHaveBeenCalledWith(
      'monitor-uid',
      expect.objectContaining({ firecall: 'aktuell', firecallWrite: false }),
    );
    expect(invalidateMock).toHaveBeenCalledWith('monitor-uid');
  });

  it('schreibt nichts, solange Einsatz und Zugang unverändert gelten', async () => {
    linkGetMock.mockResolvedValue(
      linkDoc({
        ...activeLink,
        grantedFirecallId: 'aktuell',
        grantedUntil: NOW + 90 * 60 * 1000,
        lastSeenAt: NOW - 1000,
      }),
    );
    callsGetMock.mockResolvedValue(
      calls({ id: 'aktuell', date: '2026-12-14T11:40:00Z', group: 'ffnd' }),
    );

    const result = await openMonitorSessionForToken(VALID_TOKEN, NOW, false);

    expect(result).toMatchObject({ ok: true, firecallId: 'aktuell' });
    expect(result.ok && result.firebaseToken).toBeUndefined();
    expect(userSetMock).not.toHaveBeenCalled();
    expect(setClaimsMock).not.toHaveBeenCalled();
    expect(linkUpdateMock).not.toHaveBeenCalled();
    expect(mintMock).not.toHaveBeenCalled();
  });

  it('ohne aktuellen Einsatz bleibt der Monitor ohne Einsatz-Zugang', async () => {
    linkGetMock.mockResolvedValue(linkDoc(activeLink));
    callsGetMock.mockResolvedValue(
      calls({ id: 'alt', date: '2026-12-10T08:00:00Z', group: 'ffnd' }),
    );

    const result = await openMonitorSessionForToken(VALID_TOKEN, NOW);

    expect(result).toMatchObject({ ok: true, firecallId: undefined });
    const [userData] = userSetMock.mock.calls[0];
    // FieldValue.delete() ist ein Objekt, kein String
    expect(typeof userData.firecall).not.toBe('string');
    expect(setClaimsMock).toHaveBeenCalledWith(
      'monitor-uid',
      expect.not.objectContaining({ firecall: expect.anything() }),
    );
  });

  it('meldet einen Fehler, wenn kein Token geprägt werden kann', async () => {
    linkGetMock.mockResolvedValue(linkDoc(activeLink));
    callsGetMock.mockResolvedValue(calls());
    mintMock.mockResolvedValue({ error: 'kaputt' } as never);
    expect(await openMonitorSessionForToken(VALID_TOKEN, NOW)).toEqual({
      ok: false,
      reason: 'error',
    });
  });
});

describe('monitorOverlayAllowed', () => {
  const mapLink = (overlays: string[], disabled = false) => ({
    ...activeLink,
    disabled,
    config: { view: 'map', map: { overlays } },
  });

  it('erlaubt eine Ebene, die der Link einblendet', async () => {
    linkGetMock.mockResolvedValue(linkDoc(mapLink(['stromausfaelle'])));
    expect(await monitorOverlayAllowed(VALID_TOKEN, 'stromausfaelle')).toBe(true);
  });

  it('verweigert eine Ebene, die der Link nicht einblendet', async () => {
    linkGetMock.mockResolvedValue(linkDoc(mapLink(['hydrants'])));
    expect(await monitorOverlayAllowed(VALID_TOKEN, 'stromausfaelle')).toBe(false);
  });

  it('verweigert bei deaktiviertem oder unbekanntem Link', async () => {
    linkGetMock.mockResolvedValue(linkDoc(mapLink(['verkehr'], true)));
    expect(await monitorOverlayAllowed(VALID_TOKEN, 'verkehr')).toBe(false);
    linkGetMock.mockResolvedValue(linkDoc(undefined));
    expect(await monitorOverlayAllowed(VALID_TOKEN, 'verkehr')).toBe(false);
  });

  it('fragt bei einem Token in falscher Form Firestore gar nicht', async () => {
    expect(await monitorOverlayAllowed('kurz', 'verkehr')).toBe(false);
    expect(linkGetMock).not.toHaveBeenCalled();
  });
});
