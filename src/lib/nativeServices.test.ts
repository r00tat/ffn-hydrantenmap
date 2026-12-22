// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const capacitor = vi.hoisted(() => ({ native: true, platform: 'android' }));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => capacitor.native,
    getPlatform: () => capacitor.platform,
  },
}));

import { hasNativeServices } from './nativeServices';

describe('hasNativeServices', () => {
  beforeEach(() => {
    capacitor.native = true;
  });

  it.each(['android', 'ios'])('is true in the %s app', (platform) => {
    capacitor.platform = platform;
    expect(hasNativeServices()).toBe(true);
  });

  it('is false in the browser', () => {
    capacitor.native = false;
    capacitor.platform = 'web';
    expect(hasNativeServices()).toBe(false);
  });
});
