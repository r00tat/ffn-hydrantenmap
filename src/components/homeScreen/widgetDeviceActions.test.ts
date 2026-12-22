import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const userAuthorized = vi.fn();
const actionUserRequired = vi.fn();
const docSet = vi.fn();
const docDelete = vi.fn();
const docGet = vi.fn();
const docRef = vi.fn();

vi.mock('../../app/auth', () => ({
  userAuthorized: (...args: unknown[]) => userAuthorized(...args),
  actionUserRequired: () => actionUserRequired(),
}));
vi.mock('../../server/firebase/admin', () => ({
  firestore: {
    collection: (name: string) => ({
      doc: (id: string) => {
        docRef(name, id);
        return { set: docSet, delete: docDelete, get: docGet };
      },
    }),
  },
}));

import { registerWidgetDevice } from './widgetDeviceActions';

const session = { user: { id: 'u1', isAuthorized: true } };

const reg = {
  installationId: 'inst1',
  token: 'tok',
  firecallId: 'call1',
  widgets: ['atemschutz'],
};

beforeEach(() => {
  vi.clearAllMocks();
  userAuthorized.mockResolvedValue({ id: 'call1' });
  actionUserRequired.mockResolvedValue(session);
  docGet.mockResolvedValue({ exists: true, data: () => ({ uid: 'u1' }) });
});

describe('registerWidgetDevice', () => {
  it('schreibt die Registrierung auf widgetDevice/<installationId>', async () => {
    await registerWidgetDevice(reg);
    expect(actionUserRequired).toHaveBeenCalledTimes(1);
    expect(userAuthorized).toHaveBeenCalledWith(session, 'call1');
    expect(docRef).toHaveBeenCalledWith('widgetDevice', 'inst1');
    expect(docSet).toHaveBeenCalledWith({
      uid: 'u1',
      token: 'tok',
      firecallId: 'call1',
      widgets: ['atemschutz'],
      platform: 'android',
      updatedAt: expect.any(String),
    });
  });

  it.each([
    ['ios', 'ios'],
    ['android', 'android'],
    ['web', 'android'],
  ])('stores the platform %s as %s', async (platform, stored) => {
    await registerWidgetDevice({ ...reg, platform });
    expect(docSet).toHaveBeenCalledWith(expect.objectContaining({ platform: stored }));
  });

  it('löscht die eigene Registrierung ohne Widgets', async () => {
    await registerWidgetDevice({ ...reg, widgets: [] });
    expect(docDelete).toHaveBeenCalled();
    expect(docSet).not.toHaveBeenCalled();
  });

  it('meldet auch ohne Einsatz und ohne Token ab', async () => {
    await registerWidgetDevice({ installationId: 'inst1', token: '', firecallId: '', widgets: [] });
    expect(userAuthorized).not.toHaveBeenCalled();
    expect(docDelete).toHaveBeenCalled();
  });

  it('lehnt eine Anmeldung ohne Einsatz ab', async () => {
    await expect(registerWidgetDevice({ ...reg, firecallId: '' })).rejects.toThrow(
      'invalid registration',
    );
    expect(docSet).not.toHaveBeenCalled();
  });

  it('lehnt ab, wenn die Sitzung keine Benutzer-ID hat', async () => {
    actionUserRequired.mockResolvedValue({ user: { isAuthorized: true } });
    await expect(registerWidgetDevice(reg)).rejects.toThrow();
    await expect(registerWidgetDevice({ ...reg, widgets: [] })).rejects.toThrow();
    expect(docSet).not.toHaveBeenCalled();
    expect(docDelete).not.toHaveBeenCalled();
  });

  it('löscht die Registrierung eines anderen Benutzers nicht', async () => {
    docGet.mockResolvedValue({ exists: true, data: () => ({ uid: 'other' }) });
    await registerWidgetDevice({ ...reg, widgets: [] });
    expect(docDelete).not.toHaveBeenCalled();
  });

  it('tut ohne vorhandene Registrierung nichts beim Abmelden', async () => {
    docGet.mockResolvedValue({ exists: false, data: () => undefined });
    await registerWidgetDevice({ ...reg, widgets: [] });
    expect(docDelete).not.toHaveBeenCalled();
  });

  it('überschreibt die Registrierung eines anderen Benutzers (gleiches Gerät, anderes Konto)', async () => {
    docGet.mockResolvedValue({ exists: true, data: () => ({ uid: 'other' }) });
    await registerWidgetDevice(reg);
    expect(docSet).toHaveBeenCalledWith(expect.objectContaining({ uid: 'u1' }));
  });

  it('filtert unbekannte Widget-Typen heraus', async () => {
    await registerWidgetDevice({ ...reg, widgets: ['atemschutz', 'boese'] });
    expect(docSet).toHaveBeenCalledWith(
      expect.objectContaining({ widgets: ['atemschutz'] }),
    );
  });

  it.each([
    { ...reg, installationId: 'a/b' },
    { ...reg, installationId: '  ' },
    { ...reg, token: '' },
    { ...reg, token: 'x'.repeat(4097) },
    { ...reg, installationId: 'i'.repeat(129) },
    { ...reg, widgets: [], token: 'x'.repeat(4097) },
    { ...reg, firecallId: 'a/b' },
  ])('lehnt eine ungültige Registrierung ab', async (bad) => {
    await expect(registerWidgetDevice(bad)).rejects.toThrow('invalid registration');
    expect(docSet).not.toHaveBeenCalled();
    expect(docDelete).not.toHaveBeenCalled();
  });

  it('schreibt nicht, wenn der Guard verweigert', async () => {
    userAuthorized.mockRejectedValueOnce(new Error('nope'));
    await expect(registerWidgetDevice(reg)).rejects.toThrow('nope');
    expect(docSet).not.toHaveBeenCalled();
  });

  it('setzt für das Zusagen-Widget die Gruppen aus der Sitzung, ohne Einsatz', async () => {
    actionUserRequired.mockResolvedValue({
      user: { id: 'u1', isAuthorized: true, groups: ['ffnd', 'jugend'] },
    });
    await registerWidgetDevice({
      installationId: 'inst1',
      token: 'tok',
      firecallId: '',
      widgets: ['zusagen'],
      // vom Gerät mitgeschickte Gruppen zählen nicht
      groups: ['fremd'],
    } as never);
    expect(userAuthorized).not.toHaveBeenCalled();
    expect(docSet).toHaveBeenCalledWith({
      uid: 'u1',
      token: 'tok',
      firecallId: '',
      widgets: ['zusagen'],
      groups: ['ffnd', 'jugend'],
      platform: 'android',
      updatedAt: expect.any(String),
    });
  });

  it('hält beide Widgets in einer Registrierung', async () => {
    actionUserRequired.mockResolvedValue({
      user: { id: 'u1', isAuthorized: true, groups: ['ffnd'] },
    });
    await registerWidgetDevice({ ...reg, widgets: ['atemschutz', 'zusagen'] });
    expect(userAuthorized).toHaveBeenCalled();
    expect(docSet).toHaveBeenCalledWith(
      expect.objectContaining({
        firecallId: 'call1',
        widgets: ['atemschutz', 'zusagen'],
        groups: ['ffnd'],
      }),
    );
  });

  it('setzt ohne Zusagen-Widget keine Gruppen', async () => {
    actionUserRequired.mockResolvedValue({
      user: { id: 'u1', isAuthorized: true, groups: ['ffnd'] },
    });
    await registerWidgetDevice(reg);
    expect(docSet.mock.calls[0][0]).not.toHaveProperty('groups');
  });

  it('verlangt auch für das Zusagen-Widget einen Token', async () => {
    await expect(
      registerWidgetDevice({ installationId: 'inst1', token: '', firecallId: '', widgets: ['zusagen'] }),
    ).rejects.toThrow('invalid registration');
  });
});
