// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({}));
vi.mock('next-auth', () => ({
  default: vi.fn(() => ({ handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: vi.fn() })),
}));
vi.mock('../../firebase/firebase', () => ({ firestore: {}, default: {} }));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: null, status: 'unauthenticated' })),
  signOut: vi.fn(),
}));

import { FirecallLayer } from '../../firebase/firestore';
import { FirecallItemLayer } from './FirecallItemLayer';

describe('FirecallItemLayer.data', () => {
  // Saving the edit dialog replaces the document with this data.
  it('keeps what the edit dialog does not show', () => {
    const layer = {
      name: 'Messung',
      type: 'layer',
      layerType: 'gas',
      sampleRate: 'hoch',
      labelFields: ['co'],
    } as FirecallLayer;
    expect(new FirecallItemLayer(layer).copy().filteredData()).toMatchObject({
      layerType: 'gas',
      sampleRate: 'hoch',
      labelFields: ['co'],
    });
  });
});
