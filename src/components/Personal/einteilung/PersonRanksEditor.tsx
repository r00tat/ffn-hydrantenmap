'use client';

import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputBase from '@mui/material/InputBase';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import { alpha } from '@mui/material/styles';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TableSortLabel from '@mui/material/TableSortLabel';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { savePersonQualificationRanks } from '../../../app/groups/einteilungRulesActions';
import {
  APP_QUALIFICATION_COLORS,
  APP_QUALIFICATION_MAX_LENGTH,
  sanitizeAppQualifications,
} from '../../../common/crewProposal/appQualifications';
import {
  DEFAULT_QUALIFICATION_RANK,
  MAX_QUALIFICATION_RANK,
  SEAT_RANK_KEY,
  sanitizePersonRanks,
} from '../../../common/crewProposal/einteilungRules';
import {
  buildPersonRanksCsv,
  decodeCsv,
  parseRank,
  planPersonRanksImport,
  type PersonRanksImport,
} from '../../../common/crewProposal/personRanksCsv';
import type {
  CatalogQualification,
  RecipientQualifications,
} from '../../../common/crewProposal/qualificationCatalog';
import { findPersonForRecipient, type FahrtenbuchPerson } from '../../../common/fahrtenbuch';
import { isExtern, onDutyPersons } from '../../../common/personal';
import { downloadText } from '../../firebase/download';
import { useSnackbar } from '../../providers/SnackbarProvider';
import PersonRanksImportResult from './PersonRanksImportResult';
import { QualificationChip } from './RankListEditor';

type Person = FahrtenbuchPerson & { id: string };
/** Geänderte Ränge je Person und Kürzel; `undefined` heißt: Rang entfernen. */
type Edits = Record<string, Record<string, number | undefined>>;
/** Geänderte Kürzel aus der Einsatzkarte je Person, als ganze Liste. */
type AppEdits = Record<string, string[]>;

/** Farbe aus BlaulichtSMS abgeschwächt; ungültige Angaben ergeben keine Farbe. */
function tint(color: string | undefined): string | undefined {
  if (!color) return undefined;
  try {
    return alpha(color, 0.25);
  } catch {
    return undefined;
  }
}

/**
 * Sortierschlüssel „Nachname Vorname": Die Namen im Personalstand sind
 * gemischt — aus BlaulichtSMS übernommen „Nachname Vorname", von Hand gepflegt
 * meist „Vorname Nachname". Mit Namen aus BlaulichtSMS gilt der, wie in der
 * Einteilung; sonst wandert das letzte Wort nach vorne.
 */
export function lastNameKey(name: string, blaulichtSmsName?: string): string {
  if (blaulichtSmsName) return blaulichtSmsName;
  const words = name.trim().split(/\s+/);
  return words.length > 1 ? [words.at(-1), ...words.slice(0, -1)].join(' ') : name.trim();
}

/**
 * Rang der Personen je Qualifikation als Tabelle: eine Zeile je Person, eine
 * Spalte je Kürzel. Leer heißt: kein Rang (Vorgabe 50, eintragbar 1–100). Hat die Person das Kürzel laut
 * BlaulichtSMS, ist die Zelle in dessen Farbe hinterlegt — auch ohne Rang. Ein
 * Rang lässt sich in jede Zelle eintragen, etwa nach einer neuen Ausbildung,
 * die erst der nächste Alarm zeigt. Berechtigt macht der Rang niemanden.
 *
 * Wo BlaulichtSMS das Kürzel nicht liefert, vergibt ein Haken es nur in der
 * Einsatzkarte (`zusatzQualifikationen`, etwa TEC): Das zählt dann in der
 * Einteilung wie eine Qualifikation aus dem Alarm. Ein Kürzel, das noch in
 * keiner Regel und keinem Alarm steht, lässt sich als Spalte ergänzen.
 */
export default function PersonRanksEditor({
  groupId,
  persons,
  recipients,
  catalog,
  ruleShortForms,
  appShortForms = [],
  allShortForms,
}: {
  groupId: string;
  persons: readonly FahrtenbuchPerson[];
  recipients: readonly RecipientQualifications[];
  catalog: readonly CatalogQualification[];
  /** Kürzel, die in den Regeln vorkommen — die Spalten der Vorgabe. */
  ruleShortForms: readonly string[];
  /**
   * Kürzel, die nur in der Einsatzkarte vergeben sind (TEC): immer Spalten,
   * sonst verschwänden sie nach dem Speichern, solange keine Regel sie nennt.
   */
  appShortForms?: readonly string[];
  /** Alle Kürzel: Katalog aus BlaulichtSMS plus in den Regeln verwendete. */
  allShortForms: readonly string[];
}) {
  const t = useTranslations('einteilungRules');
  const showSnackbar = useSnackbar();
  const [edits, setEdits] = useState<Edits>({});
  const [appEdits, setAppEdits] = useState<AppEdits>({});
  const [addedColumns, setAddedColumns] = useState<string[]>([]);
  const [newColumn, setNewColumn] = useState('');
  const [saving, setSaving] = useState(false);
  const [showAllColumns, setShowAllColumns] = useState(false);
  const [onlyQualified, setOnlyQualified] = useState(true);
  const [search, setSearch] = useState('');
  /** Kürzel, nach dessen Rang sortiert wird; sonst nach Nachnamen. */
  const [sortBy, setSortBy] = useState<string>();
  const [imported, setImported] = useState<PersonRanksImport>();

  // Wer ausrückt: aktiv, nicht in der Reserve, nicht extern.
  const active = useMemo(
    () =>
      onDutyPersons([...persons]).filter((p): p is Person => !!p.id && !isExtern(p)),
    [persons],
  );

  // Kürzel je Person laut den Alarmen — über ID oder eindeutigen Namen, die
  // Empfänger-IDs der Alarme sind je Alarm neu (findPersonForRecipient).
  const { alarmShortForms, sortedActive } = useMemo(() => {
    const byPerson = new Map<string, Set<string>>();
    const recipientName = new Map<string, string>();
    for (const recipient of recipients) {
      const person = findPersonForRecipient(active, recipient);
      if (!person) continue;
      const set = byPerson.get(person.id) ?? new Set<string>();
      recipient.shortForms.forEach((sf) => set.add(sf));
      byPerson.set(person.id, set);
      if (recipient.name.trim()) recipientName.set(person.id, recipient.name.trim());
    }
    const key = (p: Person) => lastNameKey(p.name, recipientName.get(p.id));
    const sorted = [...active].sort((a, b) => key(a).localeCompare(key(b), 'de'));
    return { alarmShortForms: byPerson, sortedActive: sorted };
  }, [active, recipients]);

  const columns = useMemo(() => {
    const wanted = [
      ...(showAllColumns || ruleShortForms.length === 0 ? allShortForms : ruleShortForms),
      ...appShortForms,
      ...addedColumns,
    ];
    const order = (sf: string) =>
      catalog.find((q) => q.shortForm === sf)?.order ?? Number.MAX_SAFE_INTEGER;
    // FM vorne und immer: der Rang für die Sitzplätze ohne Anforderung, den
    // jede Person haben kann (SEAT_RANK_KEY).
    return [
      SEAT_RANK_KEY,
      ...[...new Set(wanted)]
        .filter((sf) => sf !== SEAT_RANK_KEY)
        .sort((a, b) => order(a) - order(b) || a.localeCompare(b)),
    ];
  }, [showAllColumns, ruleShortForms, allShortForms, appShortForms, addedColumns, catalog]);

  const isEdited = (person: Person, shortForm: string) => shortForm in (edits[person.id] ?? {});
  const currentRank = (person: Person, shortForm: string) =>
    isEdited(person, shortForm)
      ? edits[person.id][shortForm]
      : sanitizePersonRanks(person.qualifikationRang)[shortForm];
  const hasInAlarm = (person: Person, shortForm: string) =>
    !!alarmShortForms.get(person.id)?.has(shortForm);
  const appQualifications = (person: Person) =>
    appEdits[person.id] ?? sanitizeAppQualifications(person.zusatzQualifikationen);
  const hasInApp = (person: Person, shortForm: string) =>
    appQualifications(person).includes(shortForm);
  // FM kann jede Person: Vorgabe sichtbar, aber nicht „laut Alarm" — sonst
  // stünden mit „Nur mit Qualifikation" alle in der Liste.
  const showsDefault = (person: Person, shortForm: string) =>
    shortForm === SEAT_RANK_KEY || hasInAlarm(person, shortForm) || hasInApp(person, shortForm);

  const words = search.trim().toLocaleLowerCase('de').split(/\s+/).filter(Boolean);
  // Sortiert wird nach dem gespeicherten Rang, nicht dem gerade getippten:
  // Sonst spränge die Zeile weg, in der man schreibt. Mit Qualifikation im
  // Alarm, aber ohne Rang gilt die Vorgabe; ohne Qualifikation ans Ende.
  const sortRank = (person: Person, shortForm: string) =>
    sanitizePersonRanks(person.qualifikationRang)[shortForm] ??
    (showsDefault(person, shortForm) ? DEFAULT_QUALIFICATION_RANK : Number.POSITIVE_INFINITY);
  const ordered = sortBy
    ? sortedActive
        .map((person, index) => ({ person, index, rank: sortRank(person, sortBy) }))
        .sort((a, b) => a.rank - b.rank || a.index - b.index)
        .map(({ person }) => person)
    : sortedActive;
  const rows = ordered.filter((person) => {
    const name = person.name.toLocaleLowerCase('de');
    if (!words.every((word) => name.includes(word))) return false;
    // Mit Suche immer alle Treffer — so lässt sich auch jemand ohne bekannte
    // Qualifikation ergänzen.
    if (!onlyQualified || words.length > 0) return true;
    if (person.id in appEdits) return true;
    return columns.some(
      (sf) =>
        hasInAlarm(person, sf) ||
        hasInApp(person, sf) ||
        currentRank(person, sf) !== undefined ||
        isEdited(person, sf),
    );
  });

  const changedIds = [...new Set([...Object.keys(edits), ...Object.keys(appEdits)])];

  const toggleApp = (person: Person, shortForm: string, granted: boolean) =>
    setAppEdits((current) => {
      const list = current[person.id] ?? sanitizeAppQualifications(person.zusatzQualifikationen);
      return {
        ...current,
        [person.id]: granted
          ? [...list.filter((sf) => sf !== shortForm), shortForm]
          : list.filter((sf) => sf !== shortForm),
      };
    });

  const addColumn = () => {
    const shortForm = newColumn.trim();
    if (!shortForm || shortForm.length > APP_QUALIFICATION_MAX_LENGTH) return;
    if (!columns.includes(shortForm)) setAddedColumns((current) => [...current, shortForm]);
    setNewColumn('');
  };

  const setRank = (person: Person, shortForm: string, raw: string) =>
    setEdits((current) => ({
      ...current,
      [person.id]: { ...current[person.id], [shortForm]: parseRank(raw) },
    }));

  /** The persons as the table shows them, unsaved edits included. */
  const editedPersons = () =>
    sortedActive.map((person) => {
      const ranks = sanitizePersonRanks(person.qualifikationRang);
      for (const [shortForm, rank] of Object.entries(edits[person.id] ?? {})) {
        if (rank === undefined) delete ranks[shortForm];
        else ranks[shortForm] = rank;
      }
      return {
        ...person,
        qualifikationRang: ranks,
        zusatzQualifikationen: appQualifications(person),
      };
    });

  const exportCsv = () =>
    downloadText(
      buildPersonRanksCsv(editedPersons(), [...new Set([...columns, ...allShortForms])]),
      `raenge-${groupId}.csv`,
      'text/csv;charset=utf-8',
    );

  // The file only fills the table: the changes are marked like typed ones and
  // saved with the same button, so nothing is overwritten unseen.
  const importCsv = async (file: File) => {
    const result = planPersonRanksImport(decodeCsv(await file.arrayBuffer()), editedPersons());
    setImported(result);
    setEdits((current) => {
      const next = { ...current };
      for (const { personId, ranks } of result.changes) {
        if (ranks.length === 0) continue;
        next[personId] = {
          ...next[personId],
          ...Object.fromEntries(ranks.map((r) => [r.shortForm, r.to])),
        };
      }
      return next;
    });
    setAppEdits((current) => {
      const next = { ...current };
      for (const { personId, appQualifications: app } of result.changes) {
        if (app) next[personId] = app.to;
      }
      return next;
    });
    // Short forms the table does not show otherwise, so every change is visible.
    const touched = result.changes.flatMap((c) => [
      ...c.ranks.map((r) => r.shortForm),
      ...(c.appQualifications?.to ?? []),
      ...(c.appQualifications?.from ?? []),
    ]);
    setAddedColumns((current) => [...new Set([...current, ...touched])]);
  };

  const discardEdits = () => {
    setEdits({});
    setAppEdits({});
    setImported(undefined);
  };

  const save = async () => {
    setSaving(true);
    const result = await savePersonQualificationRanks({
      groupId,
      ranks: changedIds
        .map((id) => active.find((p) => p.id === id))
        .filter((p): p is Person => !!p)
        .map((p) => {
          const ranks = sanitizePersonRanks(p.qualifikationRang);
          for (const [shortForm, rank] of Object.entries(edits[p.id] ?? {})) {
            if (rank === undefined) delete ranks[shortForm];
            else ranks[shortForm] = rank;
          }
          return {
            personId: p.id,
            qualifikationRang: ranks,
            ...(p.id in appEdits && { zusatzQualifikationen: appEdits[p.id] }),
          };
        }),
    });
    setSaving(false);
    if (result.success) {
      setEdits({});
      setAppEdits({});
      setImported(undefined);
      showSnackbar(t('ranksSaved'), 'success');
    } else {
      showSnackbar(t('saveFailed'), 'error');
    }
  };

  return (
    <Stack spacing={2}>
      <Typography color="text.secondary">{t('personRanksIntro')}</Typography>
      <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <TextField
          size="small"
          label={t('searchPerson')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          sx={{ minWidth: 220 }}
        />
        <FormControlLabel
          control={
            <Switch
              checked={onlyQualified}
              onChange={(event) => setOnlyQualified(event.target.checked)}
            />
          }
          label={t('onlyQualified')}
        />
        <FormControlLabel
          control={
            <Switch
              checked={showAllColumns}
              onChange={(event) => setShowAllColumns(event.target.checked)}
            />
          }
          label={t('allQualifications')}
        />
        <TextField
          size="small"
          label={t('addAppQualification')}
          value={newColumn}
          onChange={(event) => setNewColumn(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') addColumn();
          }}
          onBlur={addColumn}
          slotProps={{ htmlInput: { maxLength: APP_QUALIFICATION_MAX_LENGTH } }}
          sx={{ width: 160 }}
        />
        <Button onClick={exportCsv} disabled={!sortedActive.length} sx={{ ml: 'auto' }}>
          {t('ranksImport.export')}
        </Button>
        <Button component="label" disabled={!sortedActive.length || saving}>
          {t('ranksImport.import')}
          <input
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Reset, otherwise picking the same file again fires no change.
              event.target.value = '';
              if (file) void importCsv(file);
            }}
          />
        </Button>
        <Button variant="contained" onClick={save} disabled={!changedIds.length || saving}>
          {t('saveRanks')}
        </Button>
      </Stack>
      {imported && (
        <PersonRanksImportResult
          result={imported}
          onDiscard={discardEdits}
          onClose={() => setImported(undefined)}
        />
      )}

      {columns.length === 0 ? (
        <Typography color="text.secondary">{t('noQualificationColumns')}</Typography>
      ) : (
        // Kein eigener Scrollbereich: Die Tabelle scrollt mit der Seite, auch
        // seitwärts, wenn sie breiter ist. So kleben Kopfzeile und
        // Namensspalte am scrollenden Bereich der Seite statt an einem
        // zweiten innen.
        <TableContainer component={Paper} variant="outlined" sx={{ overflow: 'visible' }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell
                  sx={{ position: 'sticky', left: 0, zIndex: 3, bgcolor: 'background.paper' }}
                >
                  {t('person')}
                </TableCell>
                {columns.map((sf) => (
                  <TableCell
                    key={sf}
                    align="center"
                    sx={{ px: 0.5 }}
                    sortDirection={sortBy === sf ? 'asc' : false}
                  >
                    {/* Ein Klick sortiert nach dieser Qualifikation, der
                        nächste wieder nach Namen. */}
                    <TableSortLabel
                      active={sortBy === sf}
                      direction="asc"
                      aria-label={t('sortByQualification', { qualification: sf })}
                      onClick={() => setSortBy((current) => (current === sf ? undefined : sf))}
                      sx={{ '& .MuiTableSortLabel-icon': { mx: 0.25 } }}
                    >
                      <QualificationChip shortForm={sf} catalog={catalog} />
                    </TableSortLabel>
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={columns.length + 1}>
                    <Typography color="text.secondary">{t('noPersonsWithQualification')}</Typography>
                  </TableCell>
                </TableRow>
              )}
              {rows.map((person) => (
                <TableRow key={person.id} hover>
                  <TableCell
                    sx={{
                      position: 'sticky',
                      left: 0,
                      zIndex: 1,
                      bgcolor: 'background.paper',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {person.name}
                  </TableCell>
                  {columns.map((sf) => {
                    const known = hasInAlarm(person, sf);
                    const inApp = !known && hasInApp(person, sf);
                    const color = catalog.find((q) => q.shortForm === sf)?.backgroundColor;
                    const rank = currentRank(person, sf);
                    // Vergeben in der Einsatzkarte: nur wo BlaulichtSMS das
                    // Kürzel nicht liefert, und nicht FM (kann jede Person).
                    const grantable = !known && sf !== SEAT_RANK_KEY;
                    return (
                      <TableCell key={sf} align="center" sx={{ px: 0.5, py: 0.25, whiteSpace: 'nowrap' }}>
                        {grantable && (
                          <Checkbox
                            size="small"
                            checked={inApp}
                            onChange={(event) => toggleApp(person, sf, event.target.checked)}
                            slotProps={{
                              input: {
                                'aria-label': t('grantInApp', { name: person.name, qualification: sf }),
                              },
                            }}
                            sx={{ p: 0.25 }}
                          />
                        )}
                        <Tooltip
                          title={known ? t('inAlarm') : inApp ? t('inApp') : ''}
                          disableInteractive
                        >
                          <InputBase
                            type="number"
                            value={rank ?? ''}
                            placeholder={
                              showsDefault(person, sf) ? String(DEFAULT_QUALIFICATION_RANK) : ''
                            }
                            onChange={(event) => setRank(person, sf, event.target.value)}
                            inputProps={{
                              min: 1,
                              max: MAX_QUALIFICATION_RANK,
                              'aria-label': t('rankOfIn', { name: person.name, qualification: sf }),
                              style: { textAlign: 'center', padding: '4px 0' },
                            }}
                            sx={{
                              width: 52,
                              borderRadius: 1,
                              border: 1,
                              borderColor: isEdited(person, sf) ? 'primary.main' : 'divider',
                              bgcolor: known
                                ? tint(color)
                                : inApp
                                  ? tint(color ?? APP_QUALIFICATION_COLORS.backgroundColor)
                                  : undefined,
                              borderStyle: inApp ? 'dashed' : 'solid',
                              '& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button':
                                { WebkitAppearance: 'none', margin: 0 },
                              '& input': { MozAppearance: 'textfield' },
                            }}
                          />
                        </Tooltip>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Stack>
  );
}
