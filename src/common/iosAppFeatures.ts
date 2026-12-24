/**
 * Marker in the user agent of iOS builds that can sign in with Apple. The web
 * app is newer than many installed apps: without the entitlement and the
 * provider in the build, the native call would never answer. Set in
 * `capacitor/capacitor.config.ts`, a test keeps both in step.
 */
export const APPLE_SIGN_IN_MARKER = 'EinsatzkarteAppleSignIn';

export function supportsAppleSignIn(userAgent: string): boolean {
  return userAgent.includes(APPLE_SIGN_IN_MARKER);
}
