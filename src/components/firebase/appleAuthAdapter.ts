import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  type Auth,
  linkWithCredential,
  OAuthProvider,
  signInWithCredential,
  updateProfile,
  type User,
} from 'firebase/auth';
import { exchangeNativeIdTokenForFirebaseToken } from '../../app/actions/auth';
import { supportsAppleSignIn } from '../../common/iosAppFeatures';
import { isCapacitorNative } from './googleAuthAdapter';

export const APPLE_PROVIDER_ID = 'apple.com';

export function canSignInWithApple(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    isCapacitorNative() &&
    supportsAppleSignIn(navigator.userAgent)
  );
}

export function hasAppleProvider(user: User | null): boolean {
  return !!user?.providerData.some((p) => p.providerId === APPLE_PROVIDER_ID);
}

/** `ASAuthorizationError.canceled`: the user closed the dialog. */
export function isAppleCancellation(err: unknown): boolean {
  return /AuthorizationError.*\b1001\b/.test((err as Error)?.message ?? '');
}

/** Opens Apple's dialog. The credential can be redeemed only once. */
async function requestAppleCredential() {
  const { credential, user } = await FirebaseAuthentication.signInWithApple({
    skipNativeAuth: true,
  });
  if (!credential?.idToken) {
    throw new Error('Kein ID-Token von Apple erhalten');
  }
  return {
    credential: new OAuthProvider(APPLE_PROVIDER_ID).credential({
      idToken: credential.idToken,
      rawNonce: credential.nonce,
    }),
    displayName: user?.displayName ?? undefined,
  };
}

/**
 * The native parts (live location, measurements) need a session of their own.
 * Apple's credential is used up by then, so they get a custom token. Users who
 * are not approved yet get none; they may not write anything either.
 */
async function signInNatively(user: User): Promise<void> {
  try {
    const { token, error } = await exchangeNativeIdTokenForFirebaseToken(
      await user.getIdToken(),
    );
    if (!token) {
      console.info(`no native session after Apple sign-in: ${error}`);
      return;
    }
    await FirebaseAuthentication.signInWithCustomToken({
      token,
      skipNativeAuth: false,
    });
  } catch (err) {
    console.error('native sign-in after Apple failed (tracking may not work)', err);
  }
}

export async function signInWithApple(auth: Auth): Promise<User> {
  const { credential, displayName } = await requestAppleCredential();
  const { user } = await signInWithCredential(auth, credential);
  // Apple tells the name only at the very first sign-in.
  if (displayName && !user.displayName) {
    await updateProfile(user, { displayName });
    await user.getIdToken(true);
  }
  await signInNatively(user);
  return user;
}

/** Adds Apple as another way into the account that is signed in. */
export async function linkApple(user: User): Promise<void> {
  const { credential } = await requestAppleCredential();
  await linkWithCredential(user, credential);
}

/**
 * Apple demands that deleting an account also revokes its access. That takes a
 * fresh authorization code, so the user confirms with Apple once more. The
 * native SDK redeems it with the key stored in the Firebase console.
 */
export async function revokeAppleAccess(user: User): Promise<void> {
  const result = await FirebaseAuthentication.signInWithApple({
    skipNativeAuth: false,
  });
  if (result.user?.uid !== user.uid) {
    throw new Error('Apple account belongs to another user');
  }
  const token = result.credential?.authorizationCode;
  if (!token) throw new Error('no authorization code from Apple');
  await FirebaseAuthentication.revokeAccessToken({ token });
}
