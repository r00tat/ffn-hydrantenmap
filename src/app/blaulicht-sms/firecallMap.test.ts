import { describe, expect, it } from 'vitest';
import { linkFirecallToAlarms } from './firecallMap';

describe('linkFirecallToAlarms', () => {
  it('ordnet jedem verknüpften Alarm den Einsatz zu', () => {
    const next = linkFirecallToAlarms(
      { other: { id: 'x', name: 'X' } },
      { id: 'fc1', name: 'B3 Brand', blaulichtSmsAlarmIds: ['sirene', 'sa6'] },
      'sirene',
    );
    expect(next).toEqual({
      other: { id: 'x', name: 'X' },
      sirene: { id: 'fc1', name: 'B3 Brand' },
      sa6: { id: 'fc1', name: 'B3 Brand' },
    });
  });

  it('fällt ohne Alarmliste auf den auslösenden Alarm zurück', () => {
    expect(
      linkFirecallToAlarms({}, { id: 'fc1', name: 'B3 Brand' }, 'sirene'),
    ).toEqual({ sirene: { id: 'fc1', name: 'B3 Brand' } });
  });
});
