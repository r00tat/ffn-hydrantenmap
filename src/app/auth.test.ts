import { beforeEach, describe, expect, it, vi } from 'vitest';

const { verifyIdToken, getUser, docGet } = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  getUser: vi.fn(),
  docGet: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('next-auth', () => ({ default: () => ({ handlers: {} }) }));
vi.mock('next-auth/providers/credentials', () => ({ default: vi.fn() }));
vi.mock('next-intl/server', () => ({ getTranslations: vi.fn() }));
vi.mock('../server/firebase/admin', () => ({
  firebaseAuth: { verifyIdToken, getUser },
  firestore: { collection: () => ({ doc: () => ({ get: docGet }) }) },
}));
vi.mock('../server/auth/userRoles', () => ({}));
vi.mock('../server/userSettings/fetchUserLanguage', () => ({}));

import { checkFirebaseToken } from './auth';

describe('checkFirebaseToken', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    verifyIdToken.mockResolvedValue({ sub: 'u1', email: 'neu@ffnd.at' });
    docGet.mockResolvedValue({ exists: false, data: () => undefined });
  });

  it('accepts a new internal user with a verified address', async () => {
    getUser.mockResolvedValue({ email: 'neu@ffnd.at', emailVerified: true });
    await expect(checkFirebaseToken('t')).resolves.toMatchObject({ sub: 'u1' });
  });

  it('rejects a new internal user whose address is not verified', async () => {
    getUser.mockResolvedValue({ email: 'neu@ffnd.at', emailVerified: false });
    await expect(checkFirebaseToken('t')).rejects.toThrow('not authorized');
  });

  it('keeps accepting an approved user without a verified address', async () => {
    docGet.mockResolvedValue({ exists: true, data: () => ({ authorized: true }) });
    await expect(checkFirebaseToken('t')).resolves.toMatchObject({ sub: 'u1' });
    expect(getUser).not.toHaveBeenCalled();
  });
});
