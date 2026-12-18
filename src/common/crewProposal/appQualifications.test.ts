import { describe, expect, it } from 'vitest';
import type { CrewAssignment, CrewQualification } from '../../components/firebase/firestore';
import type { FahrtenbuchPerson } from '../fahrtenbuch';
import {
  APP_QUALIFICATION_COLORS,
  appQualificationShortForms,
  sanitizeAppQualifications,
  withAppQualifications,
} from './appQualifications';

const qualification = (shortForm: string, order = 1): CrewQualification => ({
  id: shortForm,
  shortForm,
  name: `${shortForm} lang`,
  order,
  backgroundColor: '#123456',
  color: '#ffffff',
});

const assignment = (
  id: string,
  name: string,
  qualifications?: CrewQualification[],
): CrewAssignment =>
  ({ id, recipientId: id, name, vehicleId: null, vehicleName: '', funktion: '', qualifications }) as CrewAssignment;

const person = (name: string, extra: Partial<FahrtenbuchPerson> = {}): FahrtenbuchPerson => ({
  id: name,
  name,
  active: true,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
  ...extra,
});

describe('sanitizeAppQualifications', () => {
  it('nimmt getrimmte, eindeutige Kürzel und verwirft alles andere', () => {
    expect(sanitizeAppQualifications([' TEC ', 'TEC', '', 3, 'x'.repeat(40), 'SAN'])).toEqual([
      'TEC',
      'SAN',
    ]);
    expect(sanitizeAppQualifications('TEC')).toEqual([]);
    expect(sanitizeAppQualifications(undefined)).toEqual([]);
  });
});

describe('appQualificationShortForms', () => {
  it('sammelt die Kürzel aller Personen, eindeutig und sortiert', () => {
    expect(
      appQualificationShortForms([
        person('A', { zusatzQualifikationen: ['TEC', 'SAN'] }),
        person('B', { zusatzQualifikationen: ['TEC'] }),
        person('C'),
      ]),
    ).toEqual(['SAN', 'TEC']);
  });
});

describe('withAppQualifications', () => {
  it('ergänzt die Kürzel aus dem Personalstand, über den Namen verbunden', () => {
    const [result] = withAppQualifications(
      [assignment('a1', 'Muster Max', [qualification('ATS')])],
      [person('Muster Max', { zusatzQualifikationen: ['TEC'] })],
    );
    expect(result.qualifications?.map((q) => q.shortForm)).toEqual(['ATS', 'TEC']);
    const tec = result.qualifications![1];
    expect(tec).toMatchObject({ shortForm: 'TEC', name: 'TEC', ...APP_QUALIFICATION_COLORS });
  });

  it('übernimmt Name und Farbe, wenn jemand anderer das Kürzel aus BlaulichtSMS hat', () => {
    const [, result] = withAppQualifications(
      [assignment('a1', 'Beispiel Otto', [qualification('TEC', 7)]), assignment('a2', 'Muster Max')],
      [person('Muster Max', { zusatzQualifikationen: ['TEC'] })],
    );
    expect(result.qualifications).toEqual([qualification('TEC', 7)]);
  });

  it('doppelt kein Kürzel, das schon aus BlaulichtSMS kommt', () => {
    const crew = [assignment('a1', 'Muster Max', [qualification('TEC')])];
    const result = withAppQualifications(crew, [
      person('Muster Max', { zusatzQualifikationen: ['TEC'] }),
    ]);
    expect(result[0]).toBe(crew[0]);
  });

  it('lässt Personen ohne Eintrag im Personalstand unverändert', () => {
    const crew = [assignment('a1', 'Unbekannt Uwe')];
    expect(withAppQualifications(crew, [person('Muster Max', { zusatzQualifikationen: ['TEC'] })])).toEqual(crew);
  });
});
