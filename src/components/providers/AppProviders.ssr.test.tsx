// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
// Server actions pull in NextAuth, which does not load under Vitest.
vi.mock('../../app/auth', () => ({}));
// Firebase has no project configuration in tests.
vi.mock('../firebase/firebase', () => ({
  default: {},
  firebaseApp: {},
  firestore: {},
  db: {},
  auth: {},
}));
vi.mock('firebase/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('firebase/storage')>()),
  getStorage: () => ({}),
}));

describe('AppProviders on the server', () => {
  // Leaflet reads `window` on import. A static import that reaches it (e.g.
  // through GpsProvider) turns every page into a 500, and the build does not
  // notice because the pages are rendered dynamically.
  it('can be imported without a window', async () => {
    expect(typeof window).toBe('undefined');
    const { default: AppProviders } = await import('./AppProviders');
    expect(AppProviders).toBeTypeOf('function');
  }, 60_000);
});
