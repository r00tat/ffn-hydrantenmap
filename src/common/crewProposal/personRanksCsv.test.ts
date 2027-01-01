import { describe, expect, it } from 'vitest';
import { buildPersonRanksCsv, decodeCsv, planPersonRanksImport } from './personRanksCsv';

const persons = [
  {
    id: 'p1',
    name: 'Max Muster',
    blaulichtSmsRecipientId: 'r1',
    qualifikationRang: { TMB: 40, GK: 30 },
    zusatzQualifikationen: ['TEC'],
  },
  { id: 'p2', name: 'Erika Beispiel' },
  { id: 'p3', name: 'Doppelt Name' },
  { id: 'p4', name: 'Name Doppelt' },
];

const plan = (...lines: string[]) => planPersonRanksImport(lines.join('\r\n'), persons);

describe('buildPersonRanksCsv', () => {
  it('writes one row per person and one rank column per short form, FM first', () => {
    const csv = buildPersonRanksCsv(persons.slice(0, 2), ['TMB', 'TEC']);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    // GK is not in the list of short forms but has a rank: it must not get lost.
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Name;BlaulichtSMS-ID;Nur Einsatzkarte;Rang FM;Rang TMB;Rang TEC;Rang GK',
      'Max Muster;r1;TEC;;40;;30',
      'Erika Beispiel;;;;;;',
    ]);
  });

  it('is read back without any change', () => {
    const result = planPersonRanksImport(
      buildPersonRanksCsv(persons.slice(0, 2), ['TMB']),
      persons,
    );
    expect(result).toEqual({ changes: [], issues: [] });
  });
});

describe('planPersonRanksImport', () => {
  it('reports only what differs, an empty cell removes the rank', () => {
    const { changes, issues } = plan(
      'Name;BlaulichtSMS-ID;Nur Einsatzkarte;Rang TMB;Rang GK;Rang TEC',
      'Max Muster;r1;TEC, KRF;45;;',
      'Erika Beispiel;;;;;60',
    );
    expect(issues).toEqual([]);
    expect(changes).toEqual([
      {
        personId: 'p1',
        name: 'Max Muster',
        ranks: [
          { shortForm: 'TMB', from: 40, to: 45 },
          { shortForm: 'GK', from: 30, to: undefined },
        ],
        appQualifications: { from: ['TEC'], to: ['TEC', 'KRF'] },
      },
      { personId: 'p2', name: 'Erika Beispiel', ranks: [{ shortForm: 'TEC', from: undefined, to: 60 }] },
    ]);
  });

  it('leaves everything alone that has no column in the file', () => {
    const { changes } = plan('Name;Rang TMB;Telefon;Notiz', 'Max Muster;40;123;5');
    expect(changes).toEqual([]);
  });

  it('finds the person by ID, else by the name in either order', () => {
    const { changes } = plan('Name;BlaulichtSMS-ID;Rang TEC', 'Anders;r1;10', 'Beispiel Erika;other;20');
    expect(changes.map((c) => c.personId)).toEqual(['p1', 'p2']);
  });

  it('reports unknown, ambiguous and repeated people with their row', () => {
    const { changes, issues } = plan(
      'Name;Rang TEC',
      'Niemand Da;10',
      'Doppelt Name;10',
      'Erika Beispiel;10',
      'Erika Beispiel;20',
    );
    expect(changes).toHaveLength(1);
    expect(changes[0].ranks[0].to).toBe(10);
    expect(issues).toEqual([
      { row: 2, name: 'Niemand Da', kind: 'personNotFound' },
      { row: 3, name: 'Doppelt Name', kind: 'personNotFound' },
      { row: 5, name: 'Erika Beispiel', kind: 'personRepeated' },
    ]);
  });

  it('keeps the stored rank when the cell is not a rank from 1 to 100', () => {
    const { changes, issues } = plan('Name;Rang TMB;Rang GK', 'Max Muster;0;viel');
    expect(changes).toEqual([]);
    expect(issues).toEqual([
      { row: 2, name: 'Max Muster', kind: 'rankInvalid', value: 'TMB: 0' },
      { row: 2, name: 'Max Muster', kind: 'rankInvalid', value: 'GK: viel' },
    ]);
  });

  it('reads comma separated files with a quoted list', () => {
    const { changes } = plan('Name,Nur Einsatzkarte', 'Erika Beispiel,"TEC, KRF"');
    expect(changes[0].appQualifications).toEqual({ from: [], to: ['TEC', 'KRF'] });
  });

  it('does not see a different order of the same short forms as a change', () => {
    const many = [{ id: 'p', name: 'Max Muster', zusatzQualifikationen: ['TEC', 'KRF'] }];
    expect(
      planPersonRanksImport('Name;Nur Einsatzkarte\nMax Muster;KRF, TEC', many).changes,
    ).toEqual([]);
  });

  it('rejects a short form that is too long instead of dropping it silently', () => {
    const { changes, issues } = plan(
      'Name;Nur Einsatzkarte',
      'Erika Beispiel;VielZuLangesKuerzelHier',
    );
    expect(changes).toEqual([]);
    expect(issues[0].kind).toBe('appQualificationInvalid');
  });

  it('rejects files that are empty or have no usable columns', () => {
    expect(planPersonRanksImport('', persons).fileError).toBe('fileEmpty');
    expect(plan('Name;Telefon', 'Max Muster;1').fileError).toBe('columnsMissing');
    expect(plan('Rang TMB', '1').fileError).toBe('columnsMissing');
  });
});

describe('decodeCsv', () => {
  it('reads UTF-8 and the Windows encoding Excel uses for plain CSV', () => {
    expect(decodeCsv(new TextEncoder().encode('Müller'))).toBe('Müller');
    expect(decodeCsv(new Uint8Array([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72]))).toBe('Müller');
  });
});
