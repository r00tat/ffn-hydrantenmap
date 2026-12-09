import { describe, expect, it } from 'vitest';
import {
  moveFavorite,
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
