import { describe, expect, it } from 'vitest';
import { vehicleSummaryEntries } from './vehicleSummary';

const crew = (...funktionen: string[]) => funktionen.map((funktion) => ({ funktion }));
const ids = (entries: { id: string; count: number }[]) => entries.map((e) => `${e.id}:${e.count}`);

describe('vehicleSummaryEntries', () => {
  it('zeigt ohne Regel für das Fahrzeug GK, MA und ATS, auch fehlend', () => {
    expect(ids(vehicleSummaryEntries(crew('Maschinist'), {}))).toEqual([
      'Gruppenkommandant:0',
      'Maschinist:1',
      'Atemschutzträger:0',
    ]);
  });

  it('zeigt mit Regel nur die vorgesehenen Funktionen, fehlend oder besetzt', () => {
    expect(ids(vehicleSummaryEntries(crew(), {}, ['Maschinist']))).toEqual(['Maschinist:0']);
  });

  it('zeigt eine nicht vorgesehene Funktion, sobald sie besetzt ist', () => {
    expect(
      ids(vehicleSummaryEntries(crew('Maschinist', 'Atemschutzträger'), {}, ['Einsatzleiter'])),
    ).toEqual(['Maschinist:1', 'Atemschutzträger:1']);
  });

  it('zeigt bei einem Fahrzeug ohne Positionen nur die besetzten', () => {
    expect(ids(vehicleSummaryEntries(crew('Einsatzleiter'), {}, ['Einsatzleiter']))).toEqual([
      'Einsatzleiter:1',
    ]);
  });

  it('lässt die ersetzte Funktion weiterhin weg, wenn die ersetzende da ist', () => {
    const replacedBy = { Gruppenkommandant: ['Einsatzleiter'] };
    expect(
      ids(
        vehicleSummaryEntries(crew('Einsatzleiter'), replacedBy, [
          'Gruppenkommandant',
          'Einsatzleiter',
          'Maschinist',
        ]),
      ),
    ).toEqual(['Einsatzleiter:1', 'Maschinist:0']);
  });
});
