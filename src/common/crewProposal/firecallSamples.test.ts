import { describe, expect, it } from 'vitest';
import { firecallToSample, type FirecallCrewSample } from './firecallSamples';

const firecall: FirecallCrewSample = {
  firecallId: 'f1',
  date: '2026-11-02T08:00:00Z',
  name: 'T1 Testeinsatz',
  alarmText: 'Neusiedl am See/Sirene/T1/Verkehrsunfall/Weiden am See/A4/1',
  crew: [
    { recipientId: 'old-1', name: 'Muster Max', shortForms: ['ATS'] },
    { recipientId: 'old-2', name: 'Beispiel Erika', shortForms: ['GK'] },
    { recipientId: '', name: 'Probe Hans', shortForms: [] },
    { recipientId: 'old-1', name: 'Muster Max', shortForms: ['ATS'] },
  ],
  vehicleNames: ['TLFA', 'KDTFA'],
};

describe('firecallToSample', () => {
  it('nimmt die Personen des Einsatzes mit den aktuellen Kürzeln aus BlaulichtSMS', () => {
    const sample = firecallToSample(firecall, [
      // Neue Empfänger-ID, gleicher Mensch — der Name verbindet.
      { recipientId: 'new-9', name: 'Muster Max', shortForms: ['ATS', 'GK'] },
    ]);
    expect(sample).toEqual({
      alarmId: 'firecall:f1',
      alarmDate: '2026-11-02T08:00:00Z',
      title: 'T1 Testeinsatz',
      alarmText: 'Neusiedl am See/Sirene/T1/Verkehrsunfall/Weiden am See/A4/1',
      source: 'firecall',
      vehicleNames: ['TLFA', 'KDTFA'],
      participants: [
        // Ohne aktuellen Treffer bleiben die Kürzel vom Einsatz.
        { recipientId: 'old-2', name: 'Beispiel Erika', shortForms: ['GK'] },
        { recipientId: 'old-1', name: 'Muster Max', shortForms: ['ATS', 'GK'] },
        { recipientId: 'Probe Hans', name: 'Probe Hans', shortForms: [] },
      ],
    });
  });
});
