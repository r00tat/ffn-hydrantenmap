import { describe, expect, it } from 'vitest';
import {
  atemschutzPersons,
  driverPersons,
  isAtemschutztraeger,
  isExtern,
  isKraftfahrer,
  isReserve,
  memberPersons,
  onDutyPersons,
} from './personal';

describe('isKraftfahrer', () => {
  it('gilt ohne Angabe als Kraftfahrer', () => {
    expect(isKraftfahrer({})).toBe(true);
  });

  it('folgt einer ausdrücklichen Angabe', () => {
    expect(isKraftfahrer({ kraftfahrer: true })).toBe(true);
    expect(isKraftfahrer({ kraftfahrer: false })).toBe(false);
  });
});

describe('isAtemschutztraeger', () => {
  it('gilt ohne Angabe nicht als Atemschutzträger', () => {
    expect(isAtemschutztraeger({})).toBe(false);
  });

  it('folgt einer ausdrücklichen Angabe', () => {
    expect(isAtemschutztraeger({ atemschutztraeger: true })).toBe(true);
    expect(isAtemschutztraeger({ atemschutztraeger: false })).toBe(false);
  });
});

describe('Auswahllisten', () => {
  const persons = [
    { name: 'Muster Anna' },
    { name: 'Beispiel Bernd', kraftfahrer: false, atemschutztraeger: true },
    { name: 'Probe Clara', atemschutztraeger: true },
  ];

  it('bietet als Fahrer nur Kraftfahrer an', () => {
    expect(driverPersons(persons).map((p) => p.name)).toEqual([
      'Muster Anna',
      'Probe Clara',
    ]);
  });

  it('bietet für Atemschutz nur Atemschutzträger an', () => {
    expect(atemschutzPersons(persons).map((p) => p.name)).toEqual([
      'Beispiel Bernd',
      'Probe Clara',
    ]);
  });
});

describe('Externe', () => {
  it('gilt ohne Angabe als Mitglied', () => {
    expect(isExtern({})).toBe(false);
    expect(isExtern({ extern: true })).toBe(true);
  });

  it('ist weder Kraftfahrer noch Atemschutzträger, was auch eingetragen ist', () => {
    const extern = { extern: true, kraftfahrer: true, atemschutztraeger: true };
    expect(isKraftfahrer(extern)).toBe(false);
    expect(isAtemschutztraeger(extern)).toBe(false);
  });

  it('fehlt in den Auswahllisten, inaktive Mitglieder ebenso', () => {
    const persons = [
      { name: 'Muster Anna', atemschutztraeger: true },
      { name: 'Gast Gustav', extern: true, atemschutztraeger: true },
      { name: 'Alt Otto', active: false },
    ];
    expect(driverPersons(persons).map((p) => p.name)).toEqual([
      'Muster Anna',
      'Alt Otto',
    ]);
    expect(atemschutzPersons(persons).map((p) => p.name)).toEqual([
      'Muster Anna',
    ]);
    expect(memberPersons(persons).map((p) => p.name)).toEqual(['Muster Anna']);
  });
});

describe('Reserve', () => {
  const persons = [
    { name: 'Muster Anna', atemschutztraeger: true },
    { name: 'Ruhig Rudi', reserve: true, atemschutztraeger: true },
    { name: 'Alt Otto', active: false },
    { name: 'Gast Gustav', extern: true },
  ];

  it('gilt ohne Angabe als nicht in der Reserve', () => {
    expect(isReserve({})).toBe(false);
    expect(isReserve({ reserve: true })).toBe(true);
  });

  it('behält die Qualifikationen, steht aber weder als Fahrer noch für Atemschutz zur Auswahl', () => {
    const rudi = persons[1];
    expect(isKraftfahrer(rudi)).toBe(true);
    expect(isAtemschutztraeger(rudi)).toBe(true);
    expect(driverPersons(persons).map((p) => p.name)).not.toContain('Ruhig Rudi');
    expect(atemschutzPersons(persons).map((p) => p.name)).toEqual(['Muster Anna']);
  });

  it('bleibt Mitglied (Bekleidung)', () => {
    expect(memberPersons(persons).map((p) => p.name)).toEqual(['Muster Anna', 'Ruhig Rudi']);
  });

  it('fehlt unter den Personen für den Einsatz, Externe bleiben', () => {
    expect(onDutyPersons(persons).map((p) => p.name)).toEqual(['Muster Anna', 'Gast Gustav']);
  });
});
