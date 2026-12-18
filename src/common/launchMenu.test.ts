import { describe, expect, it } from 'vitest';
import { buildLaunchMenu, launchPathFor, type MenuEntry } from './launchMenu';

function entry(overrides: Partial<MenuEntry> & { id: string }): MenuEntry {
  return { text: overrides.id, href: `/${overrides.id}`, ...overrides };
}

describe('launchPathFor', () => {
  it('nimmt den Pfad des Menüpunkts', () => {
    expect(launchPathFor(entry({ id: 'fahrtenbuch' }))).toBe('/fahrtenbuch');
  });

  it('öffnet die Karte über /map statt über die Startseite', () => {
    expect(launchPathFor(entry({ id: 'map', href: '/', einsatzSection: '' }))).toBe('/map');
  });

  it('lässt Aktionen ohne eigene Seite weg', () => {
    expect(launchPathFor(entry({ id: 'feedback', href: '#', onClick: () => {} }))).toBeUndefined();
  });

  it('öffnet Details und Geräte im Einsatz über ihre Seiten ohne Einsatz-ID', () => {
    expect(
      launchPathFor(
        entry({ id: 'details', href: '/', einsatzSection: 'details', launchPath: '/details' }),
      ),
    ).toBe('/details');
    expect(
      launchPathFor(
        entry({
          id: 'geraetEinsatz',
          href: '/einsaetze',
          einsatzSection: 'geraete',
          launchPath: '/einsatz-geraete',
        }),
      ),
    ).toBe('/einsatz-geraete');
  });

  it('lässt die Anmeldung weg', () => {
    expect(launchPathFor(entry({ id: 'login' }))).toBeUndefined();
  });
});

describe('buildLaunchMenu', () => {
  const directItems = [
    entry({ id: 'map', href: '/', einsatzSection: '' }),
    entry({ id: 'details', href: '/', einsatzSection: 'details', launchPath: '/details' }),
    entry({ id: 'firecalls', href: '/einsaetze', einsatzSection: 'einsaetze' }),
  ];
  const groups = [
    {
      id: 'groupAtemschutz',
      text: 'Atemschutz',
      children: [
        entry({ id: 'atemschutzueberwachung' }),
        entry({ id: 'adminAtemschutz', href: '/admin/atemschutz', admin: true }),
      ],
    },
    { id: 'empty', text: 'Leer', children: [entry({ id: 'hidden', admin: true })] },
  ];
  const isVisible = (item: MenuEntry) => !item.admin;

  it('übernimmt Abschnitte und nur sichtbare Punkte', () => {
    const menu = buildLaunchMenu({
      directTitle: 'Einsatz',
      directItems,
      groups,
      isVisible,
      iconPaths: { atemschutzueberwachung: 'M0 0h24v24H0z' },
    });
    expect(menu).toEqual([
      {
        title: 'Einsatz',
        items: [
          { id: 'menu:map', label: 'map', path: '/map' },
          { id: 'menu:details', label: 'details', path: '/details' },
          { id: 'menu:firecalls', label: 'firecalls', path: '/einsaetze' },
        ],
      },
      {
        title: 'Atemschutz',
        items: [
          {
            id: 'menu:atemschutzueberwachung',
            label: 'atemschutzueberwachung',
            path: '/atemschutzueberwachung',
            iconPath: 'M0 0h24v24H0z',
          },
        ],
      },
    ]);
  });

  it('lässt leere Abschnitte weg', () => {
    const menu = buildLaunchMenu({
      directTitle: 'Einsatz',
      directItems: [],
      groups,
      isVisible,
      iconPaths: {},
    });
    expect(menu.map((s) => s.title)).toEqual(['Atemschutz']);
  });
});
