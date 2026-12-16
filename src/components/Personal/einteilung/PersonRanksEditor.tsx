'use client';

import Button from '@mui/material/Button';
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
import { useLayoutEffect, useMemo, useState } from 'react';
import { savePersonQualificationRanks } from '../../../app/groups/einteilungRulesActions';
import {
  DEFAULT_QUALIFICATION_RANK,
  MAX_QUALIFICATION_RANK,
  sanitizePersonRanks,
} from '../../../common/crewProposal/einteilungRules';
import type {
  CatalogQualification,
  RecipientQualifications,
} from '../../../common/crewProposal/qualificationCatalog';
import { findPersonForRecipient, type FahrtenbuchPerson } from '../../../common/fahrtenbuch';
import { isExtern, onDutyPersons } from '../../../common/personal';
import { useSnackbar } from '../../providers/SnackbarProvider';
import { QualificationChip } from './RankListEditor';

type Person = FahrtenbuchPerson & { id: string };
/** Geänderte Ränge je Person und Kürzel; `undefined` heißt: Rang entfernen. */
type Edits = Record<string, Record<string, number | undefined>>;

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

/** Abstand unten, wie das `py` der Seite. */
const BOTTOM_GAP = 24;
const MIN_TABLE_HEIGHT = 320;

function scrollParentOf(element: HTMLElement): HTMLElement | undefined {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return undefined;
}

/**
 * Höhe, mit der die Tabelle genau bis zum unteren Rand des scrollenden
 * Bereichs reicht. Mit einer festen Höhe (70vh) scrollte die Seite außen und
 * die Tabelle innen; so scrollt nur die Tabelle, Kopfzeile und Namensspalte
 * bleiben stehen.
 */
function useFitHeight(element: HTMLElement | null): number | undefined {
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    if (!element) return;
    const parent = scrollParentOf(element);
    const update = () => {
      const parentTop = parent ? parent.getBoundingClientRect().top : 0;
      const scrolled = parent ? parent.scrollTop : window.scrollY;
      const offset = element.getBoundingClientRect().top - parentTop + scrolled;
      const visible = parent ? parent.clientHeight : window.innerHeight;
      setHeight(Math.max(MIN_TABLE_HEIGHT, Math.floor(visible - offset - BOTTOM_GAP)));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [element]);
  return height;
}

function parseRank(raw: string): number | undefined {
  const value = Number(raw);
  return raw.trim() && Number.isInteger(value) && value >= 1 && value <= MAX_QUALIFICATION_RANK
    ? value
    : undefined;
}

/**
 * Rang der Personen je Qualifikation als Tabelle: eine Zeile je Person, eine
 * Spalte je Kürzel. Leer heißt: kein Rang (Vorgabe 50, eintragbar 1–100). Hat die Person das Kürzel laut
 * BlaulichtSMS, ist die Zelle in dessen Farbe hinterlegt — auch ohne Rang. Ein
 * Rang lässt sich in jede Zelle eintragen, etwa nach einer neuen Ausbildung,
 * die erst der nächste Alarm zeigt. Berechtigt macht der Rang niemanden.
 */
export default function PersonRanksEditor({
  groupId,
  persons,
  recipients,
  catalog,
  ruleShortForms,
  allShortForms,
}: {
  groupId: string;
  persons: readonly FahrtenbuchPerson[];
  recipients: readonly RecipientQualifications[];
  catalog: readonly CatalogQualification[];
  /** Kürzel, die in den Regeln vorkommen — die Spalten der Vorgabe. */
  ruleShortForms: readonly string[];
  /** Alle Kürzel: Katalog aus BlaulichtSMS plus in den Regeln verwendete. */
  allShortForms: readonly string[];
}) {
  const t = useTranslations('einteilungRules');
  const showSnackbar = useSnackbar();
  const [edits, setEdits] = useState<Edits>({});
  const [saving, setSaving] = useState(false);
  const [showAllColumns, setShowAllColumns] = useState(false);
  const [onlyQualified, setOnlyQualified] = useState(true);
  const [search, setSearch] = useState('');
  /** Kürzel, nach dessen Rang sortiert wird; sonst nach Nachnamen. */
  const [sortBy, setSortBy] = useState<string>();
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const tableHeight = useFitHeight(container);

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
    const wanted = showAllColumns || ruleShortForms.length === 0 ? allShortForms : ruleShortForms;
    const order = (sf: string) =>
      catalog.find((q) => q.shortForm === sf)?.order ?? Number.MAX_SAFE_INTEGER;
    return [...new Set(wanted)].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  }, [showAllColumns, ruleShortForms, allShortForms, catalog]);

  const isEdited = (person: Person, shortForm: string) => shortForm in (edits[person.id] ?? {});
  const currentRank = (person: Person, shortForm: string) =>
    isEdited(person, shortForm)
      ? edits[person.id][shortForm]
      : sanitizePersonRanks(person.qualifikationRang)[shortForm];
  const hasInAlarm = (person: Person, shortForm: string) =>
    !!alarmShortForms.get(person.id)?.has(shortForm);

  const words = search.trim().toLocaleLowerCase('de').split(/\s+/).filter(Boolean);
  // Sortiert wird nach dem gespeicherten Rang, nicht dem gerade getippten:
  // Sonst spränge die Zeile weg, in der man schreibt. Mit Qualifikation im
  // Alarm, aber ohne Rang gilt die Vorgabe; ohne Qualifikation ans Ende.
  const sortRank = (person: Person, shortForm: string) =>
    sanitizePersonRanks(person.qualifikationRang)[shortForm] ??
    (hasInAlarm(person, shortForm) ? DEFAULT_QUALIFICATION_RANK : Number.POSITIVE_INFINITY);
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
    return columns.some(
      (sf) => hasInAlarm(person, sf) || currentRank(person, sf) !== undefined || isEdited(person, sf),
    );
  });

  const changedIds = Object.keys(edits);

  const setRank = (person: Person, shortForm: string, raw: string) =>
    setEdits((current) => ({
      ...current,
      [person.id]: { ...current[person.id], [shortForm]: parseRank(raw) },
    }));

  const save = async () => {
    setSaving(true);
    const result = await savePersonQualificationRanks({
      groupId,
      ranks: changedIds
        .map((id) => active.find((p) => p.id === id))
        .filter((p): p is Person => !!p)
        .map((p) => {
          const ranks = sanitizePersonRanks(p.qualifikationRang);
          for (const [shortForm, rank] of Object.entries(edits[p.id])) {
            if (rank === undefined) delete ranks[shortForm];
            else ranks[shortForm] = rank;
          }
          return { personId: p.id, qualifikationRang: ranks };
        }),
    });
    setSaving(false);
    if (result.success) {
      setEdits({});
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
        <Button
          variant="contained"
          onClick={save}
          disabled={!changedIds.length || saving}
          sx={{ ml: 'auto' }}
        >
          {t('saveRanks')}
        </Button>
      </Stack>

      {columns.length === 0 ? (
        <Typography color="text.secondary">{t('noQualificationColumns')}</Typography>
      ) : (
        <TableContainer
          ref={setContainer}
          component={Paper}
          variant="outlined"
          sx={{ maxHeight: tableHeight ?? '70vh' }}
        >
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
                    const color = catalog.find((q) => q.shortForm === sf)?.backgroundColor;
                    const rank = currentRank(person, sf);
                    return (
                      <TableCell key={sf} align="center" sx={{ px: 0.5, py: 0.25 }}>
                        <Tooltip title={known ? t('inAlarm') : ''} disableInteractive>
                          <InputBase
                            type="number"
                            value={rank ?? ''}
                            placeholder={known ? String(DEFAULT_QUALIFICATION_RANK) : ''}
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
                              bgcolor: known ? tint(color) : undefined,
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
