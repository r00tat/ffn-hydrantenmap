import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPLE_TEAM_ID, appleAppSiteAssociation, IOS_BUNDLE_ID } from './iosApp';

describe('appleAppSiteAssociation', () => {
  it('names the app with its team ID', () => {
    expect(appleAppSiteAssociation('ABCDE12345')).toEqual({
      webcredentials: { apps: ['ABCDE12345.at.ffnd.einsatzkarte'] },
    });
  });

  it.each(['', 'abc', 'ABCDE12345X'])('is missing without a valid team ID (%s)', (teamId) => {
    expect(appleAppSiteAssociation(teamId)).toBeUndefined();
  });

  it('links the configured team by default', () => {
    expect(appleAppSiteAssociation()).toEqual({
      webcredentials: { apps: [`${APPLE_TEAM_ID}.${IOS_BUNDLE_ID}`] },
    });
  });

  it('uses the bundle ID and the team of the Xcode project', () => {
    const project = readFileSync(
      path.resolve(__dirname, '../../capacitor/ios/App/App.xcodeproj/project.pbxproj'),
      'utf8',
    );
    expect(project).toContain(`PRODUCT_BUNDLE_IDENTIFIER = ${IOS_BUNDLE_ID};`);
    // App and widgets, each with Debug and Release.
    const teams = [...project.matchAll(/DEVELOPMENT_TEAM = (.*);/g)].map((m) => m[1]);
    expect(teams).toEqual(Array(4).fill(APPLE_TEAM_ID));
  });
});
