// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import deMessages from '../../../messages/de.json';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { launchPathFor } from '../../common/launchMenu';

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

  it('führt jeden Einsatzabschnitt im Schnellstart zu einer Seite ohne Einsatz-ID', () => {
    const { directItems, groups } = renderItems();
    const items = [...directItems, ...groups.flatMap((g) => g.children)];
    const appDir = path.resolve(__dirname, '../../app');
    for (const item of items.filter((i) => i.einsatzSection)) {
      const target = launchPathFor(item);
      expect(target, item.id).toBeDefined();
      expect(existsSync(path.join(appDir, target!, 'page.tsx')), `${item.id} → ${target}`).toBe(
        true,
      );
    }
    expect(launchPathFor(items.find((i) => i.id === 'geraetEinsatz')!)).toBe('/einsatz-geraete');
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

  it('hides the items of a module only when no own group has it', () => {
    const ids = () => {
      const { groups, isVisible } = renderItems();
      return groups.flatMap((g) => g.children.filter(isVisible).map((c) => c.href));
    };
    const off = { id: 'ffa', name: 'A', disabledFeatures: ['fahrtenbuch'] };
    login.current = { ...login.current, myGroups: [off, { id: 'ffb', name: 'B' }] };
    expect(ids()).toContain('/fahrtenbuch');
    login.current = { ...login.current, myGroups: [off] };
    expect(ids()).not.toContain('/fahrtenbuch');
  });
});
