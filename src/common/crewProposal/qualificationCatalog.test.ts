import { describe, expect, it } from 'vitest';
import type { BlaulichtSmsAlarm } from '../blaulichtsms';
import { buildQualificationCatalog } from './qualificationCatalog';

function fn(shortForm: string, order: number, color = '#ff0000') {
  return {
    functionId: `f-${shortForm}`,
    name: `Qualifikation ${shortForm}`,
    order,
    shortForm,
    backgroundHexColorCode: color,
    foregroundHexColorCode: '#ffffff',
  };
}

function alarm(alarmDate: string, recipients: BlaulichtSmsAlarm['recipients']): BlaulichtSmsAlarm {
  return { alarmId: alarmDate, alarmDate, recipients } as BlaulichtSmsAlarm;
}

function recipient(id: string, functions: ReturnType<typeof fn>[]) {
  return { id, name: `Person ${id}`, functions } as BlaulichtSmsAlarm['recipients'][number];
}

describe('buildQualificationCatalog', () => {
  it('vereinigt die Kürzel aller Alarme, sortiert nach Reihenfolge', () => {
    const { catalog } = buildQualificationCatalog([
      alarm('2026-12-01T10:00:00Z', [recipient('a', [fn('RLF', 2)])]),
      alarm('2026-12-02T10:00:00Z', [recipient('b', [fn('KDT', 1), fn('TMB', 3)])]),
    ]);
    expect(catalog.map((q) => q.shortForm)).toEqual(['KDT', 'RLF', 'TMB']);
    expect(catalog[0]).toMatchObject({ name: 'Qualifikation KDT', backgroundColor: '#ff0000' });
  });

  it('nimmt je Empfänger die Qualifikationen aus dem jüngsten Alarm', () => {
    const { recipients } = buildQualificationCatalog([
      alarm('2026-12-01T10:00:00Z', [recipient('a', [fn('RLF', 2)])]),
      alarm('2026-12-03T10:00:00Z', [recipient('a', [fn('RLF', 2), fn('TMB', 3)])]),
    ]);
    expect(recipients).toEqual([{ recipientId: 'a', name: 'Person a', shortForms: ['RLF', 'TMB'] }]);
  });

  it('liefert ohne Alarme nichts', () => {
    expect(buildQualificationCatalog([])).toEqual({ catalog: [], recipients: [], alarms: [] });
  });

  it('liefert die jüngsten Alarme mit den Zusagen für den Testlauf', () => {
    const { alarms } = buildQualificationCatalog([
      alarm('2026-12-01T10:00:00Z', [
        { ...recipient('a', [fn('KDT', 1)]), participation: 'yes' },
        { ...recipient('b', [fn('RLF', 2)]), participation: 'no' },
      ]),
      alarm('2026-12-02T10:00:00Z', [{ ...recipient('c', []), participation: 'pending' }]),
    ]);
    expect(alarms).toEqual([
      {
        alarmId: '2026-12-01T10:00:00Z',
        alarmDate: '2026-12-01T10:00:00Z',
        title: '',
        alarmText: '',
        participants: [{ recipientId: 'a', name: 'Person a', shortForms: ['KDT'] }],
      },
    ]);
  });
});
