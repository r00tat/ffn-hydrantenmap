import { describe, expect, it } from 'vitest';
import { countConfirmations, type BlaulichtSmsAlarm } from './blaulichtsms';

function recipient(
  id: string,
  participation: 'yes' | 'no' | 'unknown' | 'pending',
  functions: [string, number][] = [],
  hidden?: boolean,
) {
  return {
    id,
    participation,
    hidden,
    functions: functions.map(([shortForm, order]) => ({ shortForm, order })),
  };
}

const alarmWith = (recipients: unknown[]) => ({ recipients }) as unknown as BlaulichtSmsAlarm;

describe('countConfirmations', () => {
  it('zählt nur Zusagen und je Funktion in deren Reihenfolge', () => {
    const alarm = alarmWith([
      recipient('1', 'yes', [
        ['ATS', 3],
        ['GK', 1],
      ]),
      recipient('2', 'yes', [['ATS', 3]]),
      recipient('3', 'no', [['GK', 1]]),
      recipient('4', 'pending', [['MA', 2]]),
      recipient('5', 'yes'),
    ]);
    expect(countConfirmations(alarm)).toEqual({
      total: 3,
      functions: [
        { shortForm: 'GK', count: 1 },
        { shortForm: 'ATS', count: 2 },
      ],
    });
  });

  it('zählt ausgeblendete Empfänger wie Tablets nicht mit', () => {
    const alarm = alarmWith([
      recipient('1', 'yes', [['GK', 1]]),
      recipient('2', 'yes', [['GK', 1]], true),
    ]);
    expect(countConfirmations(alarm)).toEqual({
      total: 1,
      functions: [{ shortForm: 'GK', count: 1 }],
    });
  });

  it('ist ohne Zusagen leer', () => {
    expect(countConfirmations(alarmWith([recipient('1', 'no')]))).toEqual({
      total: 0,
      functions: [],
    });
  });
});
