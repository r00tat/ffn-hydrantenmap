import type { Auth, User } from 'firebase/auth';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  signInWithApple: vi.fn(),
  signInWithCustomToken: vi.fn(),
  revokeAccessToken: vi.fn(),
}));
const web = vi.hoisted(() => ({
  signInWithCredential: vi.fn(),
  linkWithCredential: vi.fn(),
  updateProfile: vi.fn(),
}));
const exchange = vi.hoisted(() => vi.fn());
const isCapacitorNative = vi.hoisted(() => vi.fn());

vi.mock('@capacitor-firebase/authentication', () => ({
  FirebaseAuthentication: native,
}));
vi.mock('firebase/auth', () => ({
  ...web,
  OAuthProvider: class {
    constructor(private providerId: string) {}
    credential(params: object) {
      return { providerId: this.providerId, ...params };
    }
  },
}));
vi.mock('../../app/actions/auth', () => ({
  exchangeNativeIdTokenForFirebaseToken: exchange,
}));
vi.mock('./googleAuthAdapter', () => ({ isCapacitorNative }));

import { APPLE_SIGN_IN_MARKER } from '../../common/iosAppFeatures';
import {
  canSignInWithApple,
  hasAppleProvider,
  isAppleCancellation,
  linkApple,
  revokeAppleAccess,
  signInWithApple,
} from './appleAuthAdapter';

const auth = {} as Auth;
const makeUser = (data: object = {}) =>
  ({
    uid: 'me',
    displayName: null,
    providerData: [],
    getIdToken: vi.fn(async () => 'id-token'),
    ...data,
  }) as unknown as User;

const appleCredential = {
  providerId: 'apple.com',
  idToken: 'apple-token',
  rawNonce: 'nonce',
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  native.signInWithApple.mockResolvedValue({
    credential: { idToken: 'apple-token', nonce: 'nonce' },
    user: { displayName: 'Max Muster' },
  });
  exchange.mockResolvedValue({ token: 'custom' });
});

describe('canSignInWithApple', () => {
  it.each([
    [true, APPLE_SIGN_IN_MARKER, true],
    [true, 'older build', false],
    [false, APPLE_SIGN_IN_MARKER, false],
  ])('native %s with user agent %s: %s', (isNative, userAgent, expected) => {
    isCapacitorNative.mockReturnValue(isNative);
    vi.stubGlobal('navigator', { userAgent });
    expect(canSignInWithApple()).toBe(expected);
  });
});

describe('isAppleCancellation', () => {
  it('recognizes the closed dialog in German and English', () => {
    const name = 'com.apple.AuthenticationServices.AuthorizationError';
    expect(isAppleCancellation(new Error(`(${name} error 1001.)`))).toBe(true);
    expect(isAppleCancellation(new Error(`(${name}-Fehler 1001.)`))).toBe(true);
    expect(isAppleCancellation(new Error(`(${name} error 1000.)`))).toBe(false);
    expect(isAppleCancellation(undefined)).toBe(false);
  });
});

describe('signInWithApple', () => {
  it('redeems the credential in the web view and signs in natively by custom token', async () => {
    const user = makeUser();
    web.signInWithCredential.mockResolvedValue({ user });

    expect(await signInWithApple(auth)).toBe(user);

    expect(native.signInWithApple).toHaveBeenCalledWith({ skipNativeAuth: true });
    expect(web.signInWithCredential).toHaveBeenCalledWith(auth, appleCredential);
    expect(web.updateProfile).toHaveBeenCalledWith(user, {
      displayName: 'Max Muster',
    });
    expect(exchange).toHaveBeenCalledWith('id-token');
    expect(native.signInWithCustomToken).toHaveBeenCalledWith({
      token: 'custom',
      skipNativeAuth: false,
    });
  });

  it('does not overwrite an existing name', async () => {
    const user = makeUser({ displayName: 'Erika Muster' });
    web.signInWithCredential.mockResolvedValue({ user });
    await signInWithApple(auth);
    expect(web.updateProfile).not.toHaveBeenCalled();
  });

  it('succeeds without a native session', async () => {
    const user = makeUser();
    web.signInWithCredential.mockResolvedValue({ user });
    exchange.mockResolvedValueOnce({ error: 'not authorized' });
    expect(await signInWithApple(auth)).toBe(user);
    expect(native.signInWithCustomToken).not.toHaveBeenCalled();

    exchange.mockRejectedValueOnce(new Error('offline'));
    expect(await signInWithApple(auth)).toBe(user);
  });

  it('fails without an ID token', async () => {
    native.signInWithApple.mockResolvedValue({ credential: null, user: null });
    await expect(signInWithApple(auth)).rejects.toThrow('Apple');
    expect(web.signInWithCredential).not.toHaveBeenCalled();
  });
});

describe('linkApple', () => {
  it('adds Apple to the signed-in user', async () => {
    const user = makeUser();
    await linkApple(user);
    expect(web.linkWithCredential).toHaveBeenCalledWith(user, appleCredential);
  });
});

describe('hasAppleProvider', () => {
  it('looks at the linked providers', () => {
    expect(hasAppleProvider(null)).toBe(false);
    expect(hasAppleProvider(makeUser())).toBe(false);
    expect(
      hasAppleProvider(makeUser({ providerData: [{ providerId: 'apple.com' }] })),
    ).toBe(true);
  });
});

describe('revokeAppleAccess', () => {
  it('revokes with a fresh authorization code', async () => {
    native.signInWithApple.mockResolvedValue({
      credential: { authorizationCode: 'code' },
      user: { uid: 'me' },
    });
    await revokeAppleAccess(makeUser());
    expect(native.signInWithApple).toHaveBeenCalledWith({ skipNativeAuth: false });
    expect(native.revokeAccessToken).toHaveBeenCalledWith({ token: 'code' });
  });

  it('does not revoke the access of another account', async () => {
    native.signInWithApple.mockResolvedValue({
      credential: { authorizationCode: 'code' },
      user: { uid: 'other' },
    });
    await expect(revokeAppleAccess(makeUser())).rejects.toThrow();
    expect(native.revokeAccessToken).not.toHaveBeenCalled();
  });
});
