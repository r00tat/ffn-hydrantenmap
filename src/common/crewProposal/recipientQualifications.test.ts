import { describe, expect, it } from 'vitest';
import type { CrewAssignment } from '../../components/firebase/firestore';
import { fillMissingQualifications, qualificationsByName } from './recipientQualifications';

const fn = (shortForm: string, order = 1) => ({
  functionId: `F-${shortForm}`,
  name: `${shortForm} lang`,
  order,
  shortForm,
  backgroundHexColorCode: '#111111',
  foregroundHexColorCode: '#ffffff',
});

const alarm = (
  alarmDate: string,
  recipients: { id: string; name: string; functions: ReturnType<typeof fn>[] }[],
) => ({ alarmDate, recipients });

describe('qualificationsByName', () => {
  const alarms = [
    alarm('2026-12-01T10:00:00Z', [{ id: 'a1', name: 'Muster Anna', functions: [fn('ATS')] }]),
    alarm('2026-12-10T10:00:00Z', [
      { id: 'a2', name: 'Muster Anna', functions: [fn('RLF', 2), fn('ATS', 1)] },
      { id: 'b2', name: 'Beispiel Bernd', functions: [] },
    ]),
  ];

  it('nimmt je Name den jüngsten Alarm und sortiert nach order', () => {
    const result = qualificationsByName(alarms, ['Muster Anna']);
    expect(result['Muster Anna'].map((q) => q.shortForm)).toEqual(['ATS', 'RLF']);
  });

  it('findet den Namen auch in anderer Reihenfolge und Schreibweise', () => {
    const result = qualificationsByName(alarms, ['anna  MUSTER']);
    expect(result['anna  MUSTER'].map((q) => q.shortForm)).toEqual(['ATS', 'RLF']);
  });

  it('liefert nur angefragte Namen mit Kürzeln', () => {
    const result = qualificationsByName(alarms, ['Beispiel Bernd', 'Unbekannt Udo']);
    expect(result).toEqual({});
  });
});

describe('fillMissingQualifications', () => {
  const base: CrewAssignment = {
    id: 'c1',
    recipientId: 'r1',
    name: 'Muster Anna',
    vehicleId: null,
    vehicleName: '',
    funktion: 'Feuerwehrmann',
  };
  const ats = { id: 'F-ATS', shortForm: 'ATS', name: 'ATS', order: 1, backgroundColor: '#1', color: '#2' };
  const rlf = { ...ats, id: 'F-RLF', shortForm: 'RLF' };

  it('ergänzt fehlende Kürzel über den Namen', () => {
    const [filled] = fillMissingQualifications([base], { 'Muster Anna': [ats] });
    expect(filled.qualifications).toEqual([ats]);
  });

  it('lässt gespeicherte Kürzel stehen', () => {
    const stored = { ...base, qualifications: [rlf] };
    const [kept] = fillMissingQualifications([stored], { 'Muster Anna': [ats] });
    expect(kept).toBe(stored);
  });

  it('lässt Einträge ohne Treffer unverändert', () => {
    const [kept] = fillMissingQualifications([base], {});
    expect(kept).toBe(base);
  });
});
