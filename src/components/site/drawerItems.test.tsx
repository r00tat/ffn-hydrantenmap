// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import deMessages from '../../../messages/de.json';

vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => ({ isAuthorized: true, isAdmin: true, isSignedIn: true }),
}));
vi.mock('../../hooks/useFirecall', () => ({
  useFirecall: () => ({ id: 'unknown', group: undefined }),
}));
vi.mock('../bugReport/BugReportProvider', () => ({
  useBugReport: () => ({ open: vi.fn() }),
}));

import { favoritableItemsById, useDrawerItems } from './drawerItems';

function renderItems() {
  return renderHook(() => useDrawerItems(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <NextIntlClientProvider locale="de" messages={deMessages}>
        {children}
      </NextIntlClientProvider>
    ),
  }).result.current;
}

describe('drawerItems', () => {
  it('vergibt jede Menüpunkt-ID nur einmal', () => {
    const { directItems, groups } = renderItems();
    const ids = [
      ...directItems.map((i) => i.id),
      ...groups.map((g) => g.id),
      ...groups.flatMap((g) => g.children.map((c) => c.id)),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.length > 0)).toBe(true);
  });

  it('bietet nur Punkte der Gruppen als Favoriten an', () => {
    const { groups } = renderItems();
    const favoritable = favoritableItemsById(groups);
    expect(favoritable.has('diary')).toBe(true);
    expect(favoritable.has('map')).toBe(false);
    expect(favoritable.has('details')).toBe(false);
  });
});
