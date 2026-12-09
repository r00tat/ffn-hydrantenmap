import { describe, expect, it } from 'vitest';
import {
  applyVisibleOrder,
  moveFavorite,
  moveVisible,
  normalizeFavorites,
  resolveFavorites,
  toggleFavorite,
} from './menuFavorites';

describe('normalizeFavorites', () => {
  it('liefert für fehlende oder falsche Werte eine leere Liste', () => {
    expect(normalizeFavorites(undefined)).toEqual([]);
    expect(normalizeFavorites(null)).toEqual([]);
    expect(normalizeFavorites('diary')).toEqual([]);
  });

  it('entfernt Duplikate und Nicht-Strings, Reihenfolge bleibt', () => {
    expect(normalizeFavorites(['b', 'a', 'b', 3, '', 'c'])).toEqual([
      'b',
      'a',
      'c',
    ]);
  });
});

describe('toggleFavorite', () => {
  it('hängt einen neuen Favoriten ans Ende', () => {
    expect(toggleFavorite(['a', 'b'], 'c')).toEqual(['a', 'b', 'c']);
  });

  it('entfernt einen vorhandenen Favoriten', () => {
    expect(toggleFavorite(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });
});

describe('moveFavorite', () => {
  it('verschiebt um eine Position nach oben und unten', () => {
    expect(moveFavorite(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moveFavorite(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c']);
  });

  it('lässt die Liste an den Rändern unverändert', () => {
    expect(moveFavorite(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
    expect(moveFavorite(['a', 'b'], 'b', 1)).toEqual(['a', 'b']);
  });

  it('ignoriert unbekannte IDs', () => {
    expect(moveFavorite(['a', 'b'], 'x', 1)).toEqual(['a', 'b']);
  });

  it('springt über ausgeblendete Einträge zum nächsten sichtbaren Nachbarn', () => {
    // `hidden` darf der Benutzer gerade nicht sehen; ein Klick muss trotzdem
    // sichtbar etwas bewegen.
    const shown = new Set(['a', 'c']);
    expect(moveFavorite(['a', 'hidden', 'c'], 'c', -1, shown)).toEqual([
      'c',
      'hidden',
      'a',
    ]);
    expect(moveFavorite(['a', 'hidden', 'c'], 'a', 1, shown)).toEqual([
      'c',
      'hidden',
      'a',
    ]);
  });

  it('bleibt ohne sichtbaren Nachbarn unverändert', () => {
    const list = ['hidden', 'a'];
    expect(moveFavorite(list, 'a', -1, new Set(['a']))).toBe(list);
  });
});

describe('resolveFavorites', () => {
  const items = new Map([
    ['a', { id: 'a', visible: true }],
    ['b', { id: 'b', visible: false }],
    ['c', { id: 'c', visible: true }],
  ]);
  const isVisible = (item: { visible: boolean }) => item.visible;

  it('liefert sichtbare Punkte in Favoritenreihenfolge', () => {
    expect(
      resolveFavorites(['c', 'a'], items, isVisible).map((i) => i.id),
    ).toEqual(['c', 'a']);
  });

  it('überspringt unbekannte und unsichtbare IDs', () => {
    expect(
      resolveFavorites(['x', 'b', 'a'], items, isVisible).map((i) => i.id),
    ).toEqual(['a']);
  });
});

describe('moveVisible', () => {
  it('verschiebt einen Eintrag an die Stelle eines anderen (Ziehen)', () => {
    expect(moveVisible(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual([
      'b',
      'c',
      'a',
      'd',
    ]);
    expect(moveVisible(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual([
      'a',
      'd',
      'b',
      'c',
    ]);
  });

  it('lässt die Reihenfolge bei unbekanntem Ziel oder gleichem Eintrag', () => {
    const list = ['a', 'b'];
    expect(moveVisible(list, 'a', 'a')).toBe(list);
    expect(moveVisible(list, 'a', 'x')).toBe(list);
  });
});

describe('applyVisibleOrder', () => {
  it('übernimmt die neue sichtbare Reihenfolge, ausgeblendete bleiben auf ihrem Platz', () => {
    expect(
      applyVisibleOrder(['a', 'hidden', 'b', 'c'], ['c', 'a', 'b']),
    ).toEqual(['c', 'hidden', 'a', 'b']);
  });

  it('ändert nichts, wenn die Reihenfolge gleich bleibt', () => {
    const list = ['a', 'hidden', 'b'];
    expect(applyVisibleOrder(list, ['a', 'b'])).toBe(list);
  });
});
