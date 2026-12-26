import { describe, expect, it } from 'vitest';
import { parseWidgetActionRequest } from './widgetAction';

const valid = {
  id: '6f1c2a54-0000-4000-8000-000000000001',
  type: 'atemschutz',
  firecallId: 'call1',
  action: 'druckabfrage',
  targetId: 'trupp1',
  values: { druck: 180, zeitpunkt: '2026-12-18T10:42:00.000Z' },
};

describe('parseWidgetActionRequest', () => {
  it('nimmt einen vollständigen Auftrag an', () => {
    expect(parseWidgetActionRequest(valid)).toEqual(valid);
  });

  it('übergeht unbekannte Felder wie fromStart', () => {
    expect(parseWidgetActionRequest({ ...valid, fromStart: true })).toEqual(valid);
  });

  it('lehnt unbekannte Widget-Typen und Aktionen ab', () => {
    expect(parseWidgetActionRequest({ ...valid, type: 'x' })).toBeUndefined();
    expect(parseWidgetActionRequest({ ...valid, action: 'loeschen' })).toBeUndefined();
  });

  it('lehnt IDs mit Schrägstrich ab', () => {
    expect(parseWidgetActionRequest({ ...valid, firecallId: 'a/b' })).toBeUndefined();
    expect(parseWidgetActionRequest({ ...valid, targetId: '..' })).toBeUndefined();
  });

  it('nimmt nur bekannte Werte mit passendem Typ', () => {
    const parsed = parseWidgetActionRequest({
      ...valid,
      values: { druck: '180', amZiel: true, boese: 1 },
    });
    expect(parsed?.values).toEqual({ amZiel: true });
  });
});

describe('parseWidgetActionRequest – Zusagen', () => {
  const zusagen = {
    id: '6f1c2a54-0000-4000-8000-000000000002',
    type: 'zusagen',
    firecallId: 'call1',
  };

  it('nimmt assign mit Fahrzeug und Funktion an', () => {
    const parsed = parseWidgetActionRequest({
      ...zusagen,
      action: 'assign',
      targetId: 'p1',
      values: { vehicleId: 'v1', funktion: 'Maschinist' },
    });
    expect(parsed).toEqual({
      ...zusagen,
      action: 'assign',
      targetId: 'p1',
      values: { vehicleId: 'v1', funktion: 'Maschinist' },
    });
  });

  it('nimmt assign mit leerem Fahrzeug (nicht eingeteilt) an', () => {
    const parsed = parseWidgetActionRequest({
      ...zusagen,
      action: 'assign',
      targetId: 'p1',
      values: { vehicleId: '' },
    });
    expect(parsed?.values).toEqual({ vehicleId: '' });
  });

  it('lehnt ein Fahrzeug mit Schrägstrich ab', () => {
    expect(
      parseWidgetActionRequest({
        ...zusagen,
        action: 'assign',
        targetId: 'p1',
        values: { vehicleId: 'a/b' },
      }),
    ).toBeUndefined();
  });

  it('nimmt setVehicle mit Personenliste an und entfernt Doppelte', () => {
    const parsed = parseWidgetActionRequest({
      ...zusagen,
      action: 'setVehicle',
      targetId: 'v1',
      values: { personIds: ['p1', 'p2', 'p1'] },
    });
    expect(parsed?.values).toEqual({ personIds: ['p1', 'p2'] });
  });

  it('lehnt ungültige oder zu lange Personenlisten ab', () => {
    const base = { ...zusagen, action: 'setVehicle', targetId: 'v1' };
    expect(parseWidgetActionRequest({ ...base, values: { personIds: 'p1' } })).toBeUndefined();
    expect(parseWidgetActionRequest({ ...base, values: { personIds: [1] } })).toBeUndefined();
    expect(parseWidgetActionRequest({ ...base, values: { personIds: ['a/b'] } })).toBeUndefined();
    expect(
      parseWidgetActionRequest({
        ...base,
        values: { personIds: Array.from({ length: 101 }, (_, i) => `p${i}`) },
      }),
    ).toBeUndefined();
  });

  it('nimmt die gezeigten Personen (shownIds) an und entfernt Doppelte', () => {
    const parsed = parseWidgetActionRequest({
      ...zusagen,
      action: 'setVehicle',
      targetId: 'v1',
      values: { personIds: ['p1'], shownIds: ['p1', 'p2', 'p2'] },
    });
    expect(parsed?.values).toEqual({ personIds: ['p1'], shownIds: ['p1', 'p2'] });
  });

  it('lehnt ungültige oder zu lange shownIds ab', () => {
    const base = { ...zusagen, action: 'setVehicle', targetId: 'v1' };
    expect(parseWidgetActionRequest({ ...base, values: { shownIds: 'p1' } })).toBeUndefined();
    expect(parseWidgetActionRequest({ ...base, values: { shownIds: ['..'] } })).toBeUndefined();
    expect(
      parseWidgetActionRequest({
        ...base,
        values: { shownIds: Array.from({ length: 101 }, (_, i) => `p${i}`) },
      }),
    ).toBeUndefined();
  });

  it('nimmt propose und refresh ohne Ziel an', () => {
    for (const action of ['propose', 'refresh']) {
      expect(
        parseWidgetActionRequest({ ...zusagen, action, targetId: '', values: {} }),
      ).toEqual({ ...zusagen, action, targetId: '', values: {} });
    }
  });

  it('lehnt Aktionen des anderen Widget-Typs ab', () => {
    expect(
      parseWidgetActionRequest({ ...zusagen, action: 'druckabfrage', targetId: 't1' }),
    ).toBeUndefined();
    expect(
      parseWidgetActionRequest({ ...zusagen, type: 'atemschutz', action: 'assign', targetId: 'p1' }),
    ).toBeUndefined();
  });

  it('verlangt bei assign ein Ziel', () => {
    expect(
      parseWidgetActionRequest({ ...zusagen, action: 'assign', targetId: '', values: {} }),
    ).toBeUndefined();
  });
});

describe('parseWidgetActionRequest – Trupp anlegen', () => {
  const anlegen = {
    ...valid,
    action: 'anlegen',
    targetId: 'egal',
    values: {
      truppName: 'Trupp 3',
      feuerwehr: 'FF Muster',
      mitglieder: ['Max Muster', 'Eva Beispiel'],
      entsendetAn: 'TLF',
    },
  };

  it('hat kein Ziel und übernimmt Name, Feuerwehr, Mitglieder und Einheit', () => {
    expect(parseWidgetActionRequest(anlegen)).toEqual({ ...anlegen, targetId: '' });
  });

  it('lehnt zu viele oder falsche Mitglieder ab', () => {
    expect(
      parseWidgetActionRequest({ ...anlegen, values: { mitglieder: ['a', 'b', 'c', 'd', 'e'] } }),
    ).toBeUndefined();
    expect(parseWidgetActionRequest({ ...anlegen, values: { mitglieder: 'Max' } })).toBeUndefined();
    expect(parseWidgetActionRequest({ ...anlegen, values: { mitglieder: [1] } })).toBeUndefined();
  });
});

describe('parseWidgetActionRequest – requests of the watch', () => {
  it('accepts a quick team and a pause, but no unknown pause', () => {
    const create = { ...valid, action: 'anlegen', targetId: '', values: { quick: true } };
    expect(parseWidgetActionRequest(create)).toEqual(create);
    expect(parseWidgetActionRequest({ ...valid, values: { pause: 'ende' } })?.values).toEqual({ pause: 'ende' });
    expect(parseWidgetActionRequest({ ...valid, values: { pause: 'x' } })).toBeUndefined();
  });
});
