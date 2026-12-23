/** Bundle ID of the iOS app, same as in `capacitor/ios/App/App.xcodeproj`. */
export const IOS_BUNDLE_ID = 'at.ffnd.einsatzkarte';

/**
 * Team ID of the Apple Developer account, ten characters. Not a secret: it is
 * part of every signed app. The Xcode project carries the same value, see
 * docs/ios-app.md.
 */
export const APPLE_TEAM_ID: string = 'HF2P6AC8KF';

export interface AppleAppSiteAssociation {
  webcredentials: { apps: string[] };
}

/**
 * Links the domain to the iOS app, so that passkeys work inside of it (the
 * counterpart of `public/.well-known/assetlinks.json`). Without a valid team
 * ID there is nothing to link.
 */
export function appleAppSiteAssociation(
  teamId: string = APPLE_TEAM_ID,
): AppleAppSiteAssociation | undefined {
  if (!/^[A-Z0-9]{10}$/.test(teamId)) return undefined;
  return { webcredentials: { apps: [`${teamId}.${IOS_BUNDLE_ID}`] } };
}
