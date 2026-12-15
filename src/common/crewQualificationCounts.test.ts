import { describe, expect, it } from 'vitest';
import type { CrewQualification } from '../components/firebase/firestore';
import { countQualifications } from './crewQualificationCounts';

const q = (id: string, shortForm: string, order: number): CrewQualification => ({
  id,
  shortForm,
  name: shortForm,
  order,
  backgroundColor: '#000',
  color: '#fff',
});

describe('countQualifications', () => {
  it('zählt je Qualifikation die Personen, in der Reihenfolge von BlaulichtSMS', () => {
    const counts = countQualifications([
      { qualifications: [q('q2', 'RLF', 2)] },
      { qualifications: [q('q1', 'ATS', 1), q('q2', 'RLF', 2)] },
      { qualifications: [q('q3', 'MA', 2)] },
      {},
    ]);
    expect(counts.map((c) => [c.qualification.shortForm, c.count])).toEqual([
      ['ATS', 1],
      ['MA', 1],
      ['RLF', 2],
    ]);
  });

  it('zählt eine Person je Kürzel nur einmal', () => {
    const counts = countQualifications([
      { qualifications: [q('q1', 'ATS', 1), q('q1b', 'ATS', 1)] },
    ]);
    expect(counts).toHaveLength(1);
    expect(counts[0].count).toBe(1);
  });

  it('liefert ohne Qualifikationen nichts', () => {
    expect(countQualifications([{}, { qualifications: [] }])).toEqual([]);
  });
});
