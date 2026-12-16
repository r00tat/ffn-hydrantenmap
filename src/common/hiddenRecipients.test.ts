import { describe, expect, it } from 'vitest';
import { markHiddenRecipients, sanitizeHiddenRecipients } from './hiddenRecipients';

describe('sanitizeHiddenRecipients', () => {
  it('behält Namen getrimmt, je Person einmal und alphabetisch', () => {
    expect(
      sanitizeHiddenRecipients([' Tablet TLFA ', 'tablet  tlfa', 'Tablet KDTFA', '', 3, null]),
    ).toEqual(['Tablet KDTFA', 'Tablet TLFA']);
  });

  it('verträgt fehlende oder kaputte Werte', () => {
    expect(sanitizeHiddenRecipients(undefined)).toEqual([]);
    expect(sanitizeHiddenRecipients('Tablet')).toEqual([]);
  });
});

describe('markHiddenRecipients', () => {
  const alarm = {
    alarmId: 'a1',
    recipients: [
      { id: 'r1', name: 'Mustermann Max', participation: 'yes' as const },
      { id: 'r2', name: 'Tablet TLFA', participation: 'yes' as const },
    ],
  };

  it('markiert Empfänger über den Namen, unabhängig von Schreibweise und Reihenfolge', () => {
    const [marked] = markHiddenRecipients([alarm], ['tlfa tablet']);
    expect(marked.recipients.map((r) => r.hidden)).toEqual([undefined, true]);
    expect(marked.alarmId).toBe('a1');
  });

  it('ändert die Alarme nicht und gibt sie ohne Liste unverändert zurück', () => {
    markHiddenRecipients([alarm], ['Tablet TLFA']);
    expect(alarm.recipients[1]).not.toHaveProperty('hidden');
    const alarms = [alarm];
    expect(markHiddenRecipients(alarms, [])).toBe(alarms);
  });
});
