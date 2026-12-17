import { describe, expect, it } from 'vitest';
import { parseSearchPosition as parse } from './coordinateSearch';
import { formatUtm } from './coordinates-grid';

const LAT = 47.95622;
const LNG = 16.91062;

/** Neusiedl als Einsatzort. */
const NEAR = { lat: 47.9485, lng: 16.8482 };
const parseSearchPosition = (input: string, near = NEAR) => parse(input, near);

function expectPosition(input: string, digits = 4) {
  const pos = parseSearchPosition(input);
  expect(pos, input).toBeDefined();
  expect(pos!.lat).toBeCloseTo(LAT, digits);
  expect(pos!.lng).toBeCloseTo(LNG, digits);
}

describe('parseSearchPosition', () => {
  it.each([
    '47.95622, 16.91062',
    '47.95622 16.91062',
    '47.95622° 16.91062°',
    '47,95622 16,91062',
    '47,95622, 16,91062',
    '47,95622; 16,91062',
    '47,95622° 16,91062°',
    '47.95622 N, 16.91062 E',
    'N 47.95622 O 16.91062',
    'https://www.google.com/maps?q=47.95622,16.91062',
  ])('liest Dezimalgrad: %s', (input) => expectPosition(input));

  it.each([
    `47°57'22.4"N 16°54'38.2"E`,
    `47° 57' 22,4" N 16° 54' 38,2" O`,
    `N 47°57.373' E 16°54.637'`,
  ])('liest Grad und Minuten: %s', (input) => expectPosition(input));

  it('liest UTM und BMN', () => {
    const utm = parseSearchPosition('33T 637993 5312283');
    expect(utm?.lat).toBeCloseTo(47.95, 1);
    expect(utm?.lng).toBeCloseTo(16.85, 1);
    const bmn = parseSearchPosition('M34 788550 312316');
    expect(bmn?.lat).toBeCloseTo(47.95, 1);
    expect(bmn?.lng).toBeCloseTo(16.85, 1);
  });

  it('dreht ein Paar mit der Länge zuerst um (Tabelle im Notfallplan)', () => {
    expectPosition('16.91062°      47.95622°');
    expectPosition('16,91062\t47,95622');
  });

  it('dreht nicht um, wenn die Himmelsrichtung dabeisteht', () => {
    expect(parseSearchPosition('16.9 N 47.9 E')).toEqual({ lat: 16.9, lng: 47.9 });
  });

  it('dreht Orte außerhalb Österreichs nicht um', () => {
    expect(parseSearchPosition('52.5, 13.4')).toEqual({ lat: 52.5, lng: 13.4 });
  });

  it.each([
    '',
    'Wiener Straße 12',
    'Hauptplatz 1, 7100 Neusiedl am See',
    'Wienerstraße 70/1',
    '7100 12',
    '7100',
    'Otto Osterhase 3',
  ])('lässt eine Adresse der Adresssuche: %s', (input) => {
    expect(parseSearchPosition(input)).toBeUndefined();
  });

  function utm(input: string, near = NEAR) {
    const pos = parseSearchPosition(input, near);
    return pos && formatUtm(pos.lat, pos.lng);
  }

  it.each([
    '33T 638002 5312229',
    '638002 5312229',
    '638002 312229',
    '33T 638002 312229',
    '38002 12229',
    '38002, 12229',
    '38002/12229',
    '33T 38002 12229',
    '33 T 0638002 UTM 5312229',
    '33T XP 38002 12229',
    '33TXP3800212229',
    'XP 38002 12229',
    'xp 3800212229',
    'MGRS 33T XP 38002 12229',
  ])('ergänzt UTM und MGRS beim Einsatzort: %s', (input) => {
    expect(utm(input)).toBe('33T 638002 5312229');
  });

  it('ergänzt über die 100-km-Linie hinweg nach der Nähe', () => {
    // Illmitz liegt südlich der Linie 5300000, Neusiedl nördlich.
    expect(utm('34886 91417')).toBe('33T 634886 5291417');
    // Wien, Rechtswert knapp über 600000, führende Null.
    expect(utm('02013 40386', { lat: 48.2, lng: 16.3 })).toBe('33U 602013 5340386');
    // Südburgenland
    expect(utm('00546 12571', { lat: 47.1, lng: 16.3 })).toBe('33T 600546 5212571');
  });

  it('liest MGRS an der Bandgrenze und gekürzt auf 10 und 100 m', () => {
    expect(utm('33U XP 53396 28356')).toBe('33U 653396 5328356');
    expect(utm('33T XN 34886 91417')).toBe('33T 634886 5291417');
    expect(utm('33T XP 3800 1222')).toBe('33T 638000 5312220');
    expect(utm('33T XP 380 122')).toBe('33T 638000 5312200');
    // Zone 32 (gerade, andere Zeilenzählung): Innsbruck
    const pos = parseSearchPosition('32T PT 81000 37000');
    expect(pos?.lat).toBeCloseTo(47.27, 1);
    expect(pos?.lng).toBeCloseTo(11.39, 1);
  });

  it('unterscheidet 6+6 Stellen zwischen UTM und Bundesmeldenetz', () => {
    const bmn = parseSearchPosition('788550 312316');
    expect(bmn?.lat).toBeCloseTo(47.948, 2);
    expect(bmn?.lng).toBeCloseTo(16.848, 2);
  });

  it.each([
    '3800 1222', // vorne oder hinten gekürzt? — nicht raten
    '38550 312316', // UTM gekürzt oder GK aus dem GIS
    'XP 380 122',
    '33T AP 38002 12229', // Spalte gibt es in Zone 33 nicht
  ])('rät nicht: %s', (input) => {
    expect(parseSearchPosition(input)).toBeUndefined();
  });
});
