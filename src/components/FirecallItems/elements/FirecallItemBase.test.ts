// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/server', () => ({}));
vi.mock('next-auth', () => ({ default: vi.fn(() => ({ handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: vi.fn() })) }));
vi.mock('next-auth/react', () => ({
  useSession: vi.fn(() => ({ data: null, status: 'unauthenticated' })),
  signOut: vi.fn(),
}));

vi.mock('../../../components/firebase/firebase', () => ({
  firestore: {},
}));

vi.mock('../../../components/firebase/firestore', () => ({
  FIRECALL_ITEMS_COLLECTION_ID: 'item',
  DataSchemaField: {},
}));

vi.mock('../../../hooks/useMapEditor', () => ({
  useMapEditable: vi.fn(() => false),
}));

import { FirecallItemBase } from './FirecallItemBase';

describe('FirecallItemBase.contextMenuItems', () => {
  it('returns null by default', () => {
    const item = new FirecallItemBase();
    const onClose = vi.fn();
    expect(item.contextMenuItems(onClose)).toBeNull();
  });
});

describe('FirecallItemBase.isRotatable', () => {
  it('ist für Elemente ohne Drehfeld false', () => {
    expect(new FirecallItemBase().isRotatable()).toBe(false);
  });
});

describe('FirecallItemBase.labelText', () => {
  const point = (fieldData: Record<string, number>) => {
    const item = new FirecallItemBase({
      name: 'CO 12 ppm | O2 20.9 %',
      type: 'marker',
      fieldData,
    });
    item._renderDataSchema = [
      { key: 'co', label: 'CO', unit: 'ppm', type: 'number' },
      { key: 'o2', label: 'O2', unit: '%', type: 'number' },
    ];
    return item;
  };

  it('is the name unless the layer selects fields', () => {
    expect(point({ co: 12, o2: 20.9 }).labelText()).toBe('CO 12 ppm | O2 20.9 %');
  });

  it('contains only the selected fields', () => {
    expect(point({ co: 12, o2: 20.9 }).labelText(['co'])).toBe('CO: 12ppm');
  });

  it('is empty when the selected field has no value', () => {
    expect(point({ o2: 20.9 }).labelText(['co'])).toBe('');
  });

  it('keeps the name of items without any data', () => {
    expect(point({}).labelText(['co'])).toBe('CO 12 ppm | O2 20.9 %');
  });
});
