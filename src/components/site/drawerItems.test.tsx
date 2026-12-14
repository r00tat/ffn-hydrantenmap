// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import deMessages from '../../../messages/de.json';

const { login } = vi.hoisted(() => ({
  login: {
    current: {} as Record<string, unknown>,
  },
}));

vi.mock('../../hooks/useFirebaseLogin', () => ({
  default: () => login.current,
}));

beforeEach(() => {
  login.current = { isAuthorized: true, isAdmin: true, isSignedIn: true };
});
vi.mock('../../hooks/useFirecall', () => ({
  useFirecall: () => ({ id: 'unknown', group: undefined }),
}));
vi.mock('../bugReport/BugReportProvider', () => ({
  useBugReport: () => ({ open: vi.fn() }),
}));

import { favoritableItemsById, useDrawerItems } from './drawerItems';

function monitorEntry() {
  return renderItems()
    .groups.find((g) => g.id === 'groupManagement')
    ?.children.find((c) => c.id === 'monitorLinks');
}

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

  it('führt Gruppen-Admins aus der Gruppenverwaltung zu den Monitoren der Heimatgruppe', () => {
    login.current = {
      isAuthorized: true,
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffa: ['gruppenadmin'], ffb: ['gruppenadmin'] },
      homeGroup: 'ffb',
    };
    expect(monitorEntry()?.href).toBe('/groups/ffb/monitor');
    // Die Funktionen der Besatzung führen in dieselbe Gruppe.
    expect(
      renderItems()
        .groups.find((g) => g.id === 'groupManagement')
        ?.children.find((c) => c.id === 'crewFunktionen')?.href,
    ).toBe('/groups/ffb/funktionen');
  });

  it('nimmt ohne passende Heimatgruppe die erste verwaltete Gruppe', () => {
    login.current = {
      isAuthorized: true,
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffa: ['gruppenadmin'], ffc: [] },
      homeGroup: 'ffc',
    };
    expect(monitorEntry()?.href).toBe('/groups/ffa/monitor');
  });

  it('zeigt den Eintrag nicht ohne gruppe.manage', () => {
    login.current = {
      isAuthorized: true,
      isAdmin: false,
      isSignedIn: true,
      groupRoles: { ffa: [] },
    };
    expect(monitorEntry()).toBeUndefined();
  });
});
