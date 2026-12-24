import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPLE_SIGN_IN_MARKER, supportsAppleSignIn } from './iosAppFeatures';

const read = (path: string) =>
  readFileSync(join(process.cwd(), 'capacitor', path), 'utf8');

describe('supportsAppleSignIn', () => {
  it('recognizes builds by the marker in the user agent', () => {
    const base = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)';
    expect(supportsAppleSignIn(base)).toBe(false);
    expect(supportsAppleSignIn(`${base} ${APPLE_SIGN_IN_MARKER}`)).toBe(true);
  });

  it('matches what the iOS build announces and brings along', () => {
    const config = read('capacitor.config.ts');
    expect(config).toContain(`appendUserAgent: '${APPLE_SIGN_IN_MARKER}'`);
    expect(config).toMatch(/providers: \[[^\]]*'apple\.com'/);
    expect(read('ios/App/App/App.entitlements')).toContain(
      'com.apple.developer.applesignin',
    );
  });
});
