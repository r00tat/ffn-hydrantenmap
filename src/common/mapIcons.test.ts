import { describe, expect, it } from 'vitest';
import { iconAnchor, itemIconSpec, MAP_ICONS } from './mapIcons';

describe('itemIconSpec', () => {
  it('Marker mit taktischem Zeichen nimmt dessen Bild', () => {
    const spec = itemIconSpec({ type: 'marker', name: 'x', zeichen: 'Person' } as never);
    expect(spec?.url).toBe('/icons/taktische_zeichen/Personen/Person.png');
    expect(spec?.size).toEqual([24, 24]);
  });

  it('Marker ohne Zeichen ist die farbige Stecknadel mit Spitze unten', () => {
    const spec = itemIconSpec({ type: 'marker', name: 'x', color: '#ff0000' } as never)!;
    expect(spec.url.startsWith('data:image/svg+xml')).toBe(true);
    expect(spec.size).toEqual([30, 30]);
    expect(iconAnchor(spec)).toEqual([15, 30]);
  });

  it('Fahrzeug mit Namen im Bild, Taktische Einheit nach Art', () => {
    const vehicle = itemIconSpec({ type: 'vehicle', name: 'TLFA', fw: 'Neusiedl' } as never)!;
    expect(vehicle.size).toEqual([45, 20]);
    expect(decodeURIComponent(vehicle.url)).toContain('TLFA');
    expect(itemIconSpec({ type: 'tacticalUnit', name: 'x', unitType: 'gruppe' } as never)?.url).toBe(
      '/icons/taktische_zeichen/Formation_von_Kraeften/Gruppe.png',
    );
  });

  it('Hydrant nach Bauart, Rohr nach Art', () => {
    expect(itemIconSpec({ type: 'hydrant', name: 'h', typ: 'Unterflurhydrant' } as never)?.url).toBe(
      '/icons/unterflur-hydrant-icon.png',
    );
    expect(itemIconSpec({ type: 'rohr', name: 'r', art: 'C' } as never)?.url).toBe(
      '/icons/rohr-c.svg',
    );
  });

  it('ohne Mittelpunkt-Angabe liegt der Anker in der Mitte wie bei Leaflet', () => {
    expect(iconAnchor(MAP_ICONS.circle)).toEqual([6, 6]);
    expect(iconAnchor({ url: '/x.png', size: [24, 24] })).toEqual([12, 12]);
  });

  it('Linien, Flächen und Zeichnungen haben kein eigenes Symbol auf der Karte', () => {
    expect(itemIconSpec({ type: 'line', name: 'l' } as never)).toBeUndefined();
    expect(itemIconSpec({ type: 'area', name: 'a' } as never)).toBeUndefined();
    expect(itemIconSpec({ type: 'drawing', name: 'd' } as never)).toBeUndefined();
    expect(itemIconSpec({ type: 'diary', name: 'd' } as never)).toBeUndefined();
  });
});
