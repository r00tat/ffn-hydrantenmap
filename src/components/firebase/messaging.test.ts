import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: vi.fn(() => false) },
}));
vi.mock('../../lib/permissions', () => ({
  ensureNotifications: vi.fn(),
}));
vi.mock('./firebase', () => ({ default: {} }));
vi.mock('firebase/messaging', () => ({
  getMessaging: vi.fn(),
  getToken: vi.fn(),
  isSupported: vi.fn(async () => false),
}));

describe('requestPermission', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it('returns false when the Notification API is unavailable (web)', async () => {
    const original = (globalThis as { Notification?: unknown }).Notification;
    delete (globalThis as { Notification?: unknown }).Notification;
    try {
      const { Capacitor } = await import('@capacitor/core');
      (Capacitor.isNativePlatform as ReturnType<typeof vi.fn>).mockReturnValue(
        false,
      );
      const { requestPermission } = await import('./messaging');
      await expect(requestPermission()).resolves.toBe(false);
    } finally {
      if (original !== undefined) {
        (globalThis as { Notification?: unknown }).Notification = original;
      }
    }
  });

  it('on native: delegates to ensureNotifications', async () => {
    const { Capacitor } = await import('@capacitor/core');
    const { ensureNotifications } = await import('../../lib/permissions');
    (Capacitor.isNativePlatform as ReturnType<typeof vi.fn>).mockReturnValue(
      true,
    );
    (ensureNotifications as ReturnType<typeof vi.fn>).mockResolvedValue(true);
    const { requestPermission } = await import('./messaging');
    const result = await requestPermission();
    expect(ensureNotifications).toHaveBeenCalled();
    expect(result).toBe(true);
  });
});

describe('getMessagingToken', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it('liefert undefined, ohne getMessaging aufzurufen, wenn der Browser Messaging nicht kann', async () => {
    const messagingSdk = await import('firebase/messaging');
    (messagingSdk.isSupported as ReturnType<typeof vi.fn>).mockResolvedValue(
      false,
    );
    const { getMessagingToken } = await import('./messaging');
    await expect(getMessagingToken()).resolves.toBeUndefined();
    expect(messagingSdk.getMessaging).not.toHaveBeenCalled();
  });

  it('liefert undefined statt zu werfen, wenn die Registrierung des Service Workers scheitert', async () => {
    const messagingSdk = await import('firebase/messaging');
    (messagingSdk.isSupported as ReturnType<typeof vi.fn>).mockResolvedValue(
      true,
    );
    const originalNotification = (globalThis as { Notification?: unknown })
      .Notification;
    (globalThis as { Notification?: unknown }).Notification = {
      permission: 'granted',
    };
    const register = vi.fn(async () => {
      throw new DOMException('An SSL certificate error occurred', 'SecurityError');
    });
    const originalSw = Object.getOwnPropertyDescriptor(
      navigator,
      'serviceWorker',
    );
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { register, getRegistrations: vi.fn(async () => []) },
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { getMessagingToken } = await import('./messaging');
      await expect(getMessagingToken()).resolves.toBeUndefined();
      expect(register).toHaveBeenCalled();
      expect(messagingSdk.getToken).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      if (originalSw) {
        Object.defineProperty(navigator, 'serviceWorker', originalSw);
      } else {
        delete (navigator as { serviceWorker?: unknown }).serviceWorker;
      }
      (globalThis as { Notification?: unknown }).Notification =
        originalNotification;
    }
  });
});
