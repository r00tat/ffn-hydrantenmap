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
