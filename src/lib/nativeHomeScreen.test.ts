import { describe, expect, it } from 'vitest';
import { toEinsatzWidgetSnapshot } from './nativeHomeScreen';

describe('toEinsatzWidgetSnapshot', () => {
  it('übernimmt Name, Art und Zeiten als Millisekunden', () => {
    const snapshot = toEinsatzWidgetSnapshot(
      {
        id: 'abc',
        name: 'B2 Brand Wohnhaus',
        art: 'uebung',
        group: 'ffnd',
        date: '2026-12-18T13:30:00.000Z',
        abruecken: '2026-12-18T15:00:00.000Z',
        description: 'Musterstraße 1',
      },
      'ffndev',
    );
    expect(snapshot).toEqual({
      id: 'abc',
      name: 'B2 Brand Wohnhaus',
      art: 'uebung',
      group: 'ffnd',
      description: 'Musterstraße 1',
      dateMs: Date.parse('2026-12-18T13:30:00.000Z'),
      abrueckenMs: Date.parse('2026-12-18T15:00:00.000Z'),
      firestoreDb: 'ffndev',
    });
  });

  it('fehlende Art gilt als Einsatz, fehlende Zeiten bleiben weg', () => {
    const snapshot = toEinsatzWidgetSnapshot({ id: 'x', name: 'T1' }, '');
    expect(snapshot?.art).toBe('einsatz');
    expect(snapshot?.dateMs).toBeUndefined();
    expect(snapshot?.abrueckenMs).toBeUndefined();
    expect(snapshot?.description).toBe('');
  });

  it('liest auch die deutsche Schreibweise älterer Einsätze', () => {
    const snapshot = toEinsatzWidgetSnapshot(
      { id: 'x', name: 'T1', date: '18.12.2026 14:30:00' },
      '',
    );
    expect(snapshot?.dateMs).toBe(new Date(2026, 11, 18, 14, 30, 0).getTime());
  });

  it('ohne geladenen Einsatz kein Schnappschuss', () => {
    expect(toEinsatzWidgetSnapshot(undefined, '')).toBeUndefined();
    expect(toEinsatzWidgetSnapshot({ id: 'unknown', name: '' }, '')).toBeUndefined();
  });
});
