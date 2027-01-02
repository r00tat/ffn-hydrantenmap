import { findPersonForRecipient, type FahrtenbuchPerson } from '../fahrtenbuch';
import { csvFeld, parseCsvRaster } from '../fuellprotokollCsv';
import { APP_QUALIFICATION_MAX_LENGTH, sanitizeAppQualifications } from './appQualifications';
import { MAX_QUALIFICATION_RANK, SEAT_RANK_KEY, sanitizePersonRanks } from './einteilungRules';

/**
 * Exchange format of the table "Rang je Qualifikation": edit it in a
 * spreadsheet or carry it from one environment to another
 * (docs/einteilung-vorschlag.md, "Ränge als CSV").
 *
 * The headers are German constants, not translations: a file exported with the
 * English UI must be readable with the German one. Rank columns carry a prefix,
 * so a column somebody adds for their own notes is never taken for a short form.
 */
const COLUMN_NAME = 'Name';
const COLUMN_ID = 'BlaulichtSMS-ID';
const COLUMN_APP = 'Nur Einsatzkarte';
const RANK_PREFIX = 'Rang ';

type CsvPerson = Pick<
  FahrtenbuchPerson,
  'id' | 'name' | 'blaulichtSmsRecipientId' | 'qualifikationRang' | 'zusatzQualifikationen'
>;

export interface PersonRanksChange {
  personId: string;
  name: string;
  /** Only the ranks that differ; `to` is undefined when the rank is removed. */
  ranks: { shortForm: string; from?: number; to?: number }[];
  /** Set only if the short forms granted in the app differ. */
  appQualifications?: { from: string[]; to: string[] };
}

export interface PersonRanksIssue {
  /** Row in the file, counting the header. */
  row: number;
  name: string;
  kind: 'personNotFound' | 'personRepeated' | 'rankInvalid' | 'appQualificationInvalid';
  value?: string;
}

export interface PersonRanksImport {
  changes: PersonRanksChange[];
  issues: PersonRanksIssue[];
  /** Set if the file as a whole cannot be used. */
  fileError?: 'fileEmpty' | 'columnsMissing';
}

/** A rank as typed: whole number from 1 to 100, otherwise undefined. */
export function parseRank(raw: string): number | undefined {
  const value = Number(raw);
  return raw.trim() && Number.isInteger(value) && value >= 1 && value <= MAX_QUALIFICATION_RANK
    ? value
    : undefined;
}

/**
 * Excel saves "CSV" in the Windows encoding unless "CSV UTF-8" is picked.
 * Read as UTF-8 that would garble every umlaut, and the names would not match.
 */
export function decodeCsv(bytes: Uint8Array | ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * The table as CSV. Short forms somebody has a rank for always get a column,
 * also when they are missing in `shortForms`. Semicolon and BOM for Excel.
 */
export function buildPersonRanksCsv(
  persons: readonly CsvPerson[],
  shortForms: readonly string[],
): string {
  const columns = [
    ...new Set([
      SEAT_RANK_KEY,
      ...shortForms,
      ...persons.flatMap((p) => Object.keys(sanitizePersonRanks(p.qualifikationRang))),
    ]),
  ];
  const rows = persons.map((p) => {
    const ranks = sanitizePersonRanks(p.qualifikationRang);
    return [
      p.name,
      p.blaulichtSmsRecipientId ?? '',
      sanitizeAppQualifications(p.zusatzQualifikationen).join(', '),
      ...columns.map((sf) => String(ranks[sf] ?? '')),
    ];
  });
  return (
    '\uFEFF' +
    [[COLUMN_NAME, COLUMN_ID, COLUMN_APP, ...columns.map((sf) => RANK_PREFIX + sf)], ...rows]
      .map((row) => row.map(csvFeld).join(';'))
      .join('\r\n')
  );
}

/**
 * Compares the file with the persons. Nothing is written here. A column that
 * is missing leaves its values alone, an empty cell removes the rank. Document
 * IDs are not part of the file, they differ between dev and prod; people are
 * found by BlaulichtSMS ID, else by an unambiguous name.
 */
export function planPersonRanksImport(
  text: string,
  persons: readonly CsvPerson[],
): PersonRanksImport {
  const [header, ...rows] = parseCsvRaster(text);
  if (!header || rows.length === 0) return { changes: [], issues: [], fileError: 'fileEmpty' };

  const titles = header.map((title) => title.trim());
  const nameIndex = titles.indexOf(COLUMN_NAME);
  const idIndex = titles.indexOf(COLUMN_ID);
  const appIndex = titles.indexOf(COLUMN_APP);
  const rankColumns = titles.flatMap((title, index) => {
    const shortForm = title.startsWith(RANK_PREFIX) ? title.slice(RANK_PREFIX.length).trim() : '';
    return shortForm ? [{ shortForm, index }] : [];
  });
  if ((nameIndex < 0 && idIndex < 0) || (appIndex < 0 && rankColumns.length === 0)) {
    return { changes: [], issues: [], fileError: 'columnsMissing' };
  }

  const changes: PersonRanksChange[] = [];
  const issues: PersonRanksIssue[] = [];
  const seen = new Set<string>();

  rows.forEach((cells, rowIndex) => {
    const cell = (index: number) => (index < 0 ? '' : (cells[index] ?? '').trim());
    const row = rowIndex + 2;
    const recipientId = cell(idIndex);
    const name = cell(nameIndex);
    const person = findPersonForRecipient(persons, { recipientId, name });
    if (!person?.id) {
      issues.push({ row, name: name || recipientId, kind: 'personNotFound' });
      return;
    }
    if (seen.has(person.id)) {
      issues.push({ row, name: person.name, kind: 'personRepeated' });
      return;
    }
    seen.add(person.id);

    const stored = sanitizePersonRanks(person.qualifikationRang);
    const ranks: PersonRanksChange['ranks'] = [];
    for (const { shortForm, index } of rankColumns) {
      const raw = cell(index);
      const to = parseRank(raw);
      if (raw && to === undefined) {
        issues.push({ row, name: person.name, kind: 'rankInvalid', value: `${shortForm}: ${raw}` });
      } else if (to !== stored[shortForm]) {
        ranks.push({ shortForm, from: stored[shortForm], to });
      }
    }

    let appQualifications: PersonRanksChange['appQualifications'];
    if (appIndex >= 0) {
      const from = sanitizeAppQualifications(person.zusatzQualifikationen);
      const listed = cell(appIndex).split(/[,;]/).map((sf) => sf.trim()).filter(Boolean);
      const invalid = listed.filter((sf) => sf.length > APP_QUALIFICATION_MAX_LENGTH);
      const to = sanitizeAppQualifications(listed);
      if (invalid.length > 0) {
        issues.push({
          row,
          name: person.name,
          kind: 'appQualificationInvalid',
          value: invalid.join(', '),
        });
      } else if (to.length !== from.length || to.some((sf) => !from.includes(sf))) {
        appQualifications = { from, to };
      }
    }

    if (ranks.length > 0 || appQualifications) {
      changes.push({
        personId: person.id,
        name: person.name,
        ranks,
        ...(appQualifications && { appQualifications }),
      });
    }
  });

  return { changes, issues };
}
