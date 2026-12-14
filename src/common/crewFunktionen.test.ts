import { describe, expect, it } from 'vitest';
import {
  BUILTIN_CREW_FUNKTIONEN,
  crewFunktionChipSx,
  DEFAULT_CREW_FUNKTION,
  findCrewFunktion,
  newCustomFunktionId,
  resolveCrewFunktionen,
} from './crewFunktionen';

const ids = (list: { id: string }[]) => list.map((f) => f.id);

describe('resolveCrewFunktionen', () => {
  it('liefert ohne Konfiguration die Vorgaben in fester Reihenfolge', () => {
    const list = resolveCrewFunktionen(undefined);
    expect(ids(list)).toEqual([
      'Feuerwehrmann',
      'Maschinist',
      'Gruppenkommandant',
      'Atemschutzträger',
      'Zugskommandant',
      'Einsatzleiter',
    ]);
    expect(list.every((f) => f.builtin)).toBe(true);
  });

  it('hat die Vorgabefarben der Feuerwehr', () => {
    const byId = Object.fromEntries(BUILTIN_CREW_FUNKTIONEN.map((f) => [f.id, f]));
    expect(byId.Gruppenkommandant).toMatchObject({ shortForm: 'GK', backgroundColor: '#2e7d32' });
    expect(byId.Maschinist).toMatchObject({ shortForm: 'MA', backgroundColor: '#1565c0' });
    expect(byId['Atemschutzträger']).toMatchObject({ shortForm: 'ATS', backgroundColor: '#f9a825' });
    expect(byId.Zugskommandant).toMatchObject({
      shortForm: 'ZK',
      backgroundColor: '#ffffff',
      color: '#000000',
      borderColor: '#000000',
    });
    expect(byId.Einsatzleiter).toMatchObject({
      shortForm: 'EL',
      backgroundColor: '#e200ff',
      color: '#000000',
    });
  });

  it('übernimmt Reihenfolge, Kürzel, Farben und Ausblenden aus der Gruppe', () => {
    const list = resolveCrewFunktionen([
      { id: 'Einsatzleiter', name: 'EL', shortForm: 'EL', backgroundColor: '#ff0000' },
      { id: 'Maschinist', name: 'Maschinist', shortForm: 'MASCH', hidden: true },
    ]);
    expect(ids(list).slice(0, 2)).toEqual(['Einsatzleiter', 'Maschinist']);
    expect(list[0].backgroundColor).toBe('#ff0000');
    expect(list[1]).toMatchObject({ shortForm: 'MASCH', hidden: true, builtin: true });
  });

  it('hängt fehlende Grundfunktionen an: sie lassen sich nicht löschen', () => {
    const list = resolveCrewFunktionen([{ id: 'Einsatzleiter', name: 'EL', shortForm: 'EL' }]);
    expect(ids(list)).toHaveLength(6);
    expect(ids(list)[0]).toBe('Einsatzleiter');
  });

  it('nimmt eigene Funktionen auf und verwirft ungültige Einträge und Farben', () => {
    const list = resolveCrewFunktionen([
      { id: 'c-san', name: ' Sanitäter ', shortForm: ' SAN ', backgroundColor: 'red' },
      { id: 'c-san', name: 'doppelt', shortForm: 'X' },
      { id: '', name: 'ohne ID', shortForm: 'Y' },
      { id: 'c-leer', name: '', shortForm: '' },
      'kaputt',
    ]);
    const san = list.find((f) => f.id === 'c-san')!;
    expect(san).toMatchObject({ name: 'Sanitäter', shortForm: 'SAN', builtin: false });
    expect(san.backgroundColor).toBeUndefined();
    expect(ids(list).filter((id) => id === 'c-san')).toHaveLength(1);
    expect(ids(list)).not.toContain('c-leer');
    expect(ids(list)).not.toContain('');
  });

  it('akzeptiert auch ein Dokument mit `funktionen`', () => {
    const list = resolveCrewFunktionen({
      funktionen: [{ id: 'Maschinist', name: 'Maschinist', shortForm: 'M' }],
    });
    expect(list[0]).toMatchObject({ id: 'Maschinist', shortForm: 'M' });
  });

  it('fällt bei leerem Kürzel einer Grundfunktion auf die Vorgabe zurück', () => {
    const list = resolveCrewFunktionen([{ id: 'Maschinist', name: '', shortForm: '' }]);
    expect(list[0]).toMatchObject({ id: 'Maschinist', name: 'Maschinist', shortForm: 'MA' });
  });
});

describe('findCrewFunktion', () => {
  const list = resolveCrewFunktionen(undefined);

  it('findet eine Funktion über ihre ID', () => {
    expect(findCrewFunktion(list, 'Maschinist').shortForm).toBe('MA');
  });

  it('zeigt eine unbekannte (gelöschte) Funktion mit ihrem Namen', () => {
    expect(findCrewFunktion(list, 'Sanitäter')).toMatchObject({
      id: 'Sanitäter',
      name: 'Sanitäter',
      shortForm: 'SAN',
    });
  });

  it('nimmt ohne Wert die Vorgabe FM', () => {
    expect(findCrewFunktion(list, undefined).id).toBe(DEFAULT_CREW_FUNKTION);
  });
});

describe('crewFunktionChipSx', () => {
  it('setzt Hintergrund, Schrift und Rahmen', () => {
    expect(
      crewFunktionChipSx({
        id: 'x',
        name: 'x',
        shortForm: 'x',
        builtin: false,
        backgroundColor: '#ffffff',
        color: '#000000',
        borderColor: '#000000',
      }),
    ).toEqual({
      backgroundColor: '#ffffff',
      color: '#000000',
      border: '2px solid #000000',
    });
  });

  it('lässt ohne Farben die Standardfarbe stehen', () => {
    expect(
      crewFunktionChipSx({ id: 'x', name: 'x', shortForm: 'x', builtin: false }),
    ).toEqual({});
  });
});

describe('newCustomFunktionId', () => {
  it('erzeugt eine freie ID mit Präfix', () => {
    const id = newCustomFunktionId(['c-1']);
    expect(id.startsWith('c-')).toBe(true);
    expect(id).not.toBe('c-1');
  });
});
