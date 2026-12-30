'use client';

import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import CircularProgress from '@mui/material/CircularProgress';
import Fab from '@mui/material/Fab';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useFirecallAIQueryStream } from '../../app/ai/aiQuery';
import { formatTimestamp } from '../../common/time-format';
import { useFirebaseCollectionState } from '../../hooks/useFirebaseCollection';
import useFirecall, {
  FirecallContext,
  useFirecallId,
} from '../../hooks/useFirecall';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import usePendingDocIds from '../../hooks/usePendingDocIds';
import PendingSyncIcon from '../site/PendingSyncIcon';
import OfflineListHint from '../site/OfflineListHint';
import { useFirecallItems } from '../firebase/firestoreHooks';
import AiAssistantButton from '../Map/AiAssistantButton';
import { downloadRowsAsCsv } from '../firebase/download';
import {
  Diary,
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  FirecallItem,
  filterActiveItems,
} from '../firebase/firestore';
import { DownloadButton } from '../inputs/DownloadButton';
import { buildDiaries } from './diary-entries';
import DiaryButtons from './DiaryButtons';
import { DiaryContactInput, useDiaryContacts } from './DiaryContactField';
import DiaryDoneButton from './DiaryDoneButton';
import { filterDiaries } from './diaryFilter';
import McpOriginChip from '../mcp/McpOriginChip';
import { useHotkey } from '../hotkeys/HotkeyProvider';
import useHighlightedEntry from '../hotkeys/useHighlightedEntry';
import { useDocumentEntryDialog } from './useDocumentEntryDialog';
import {
  useHistoryPathSegments,
  useMapEditorCanEdit,
} from '../../hooks/useMapEditor';

export function useDiaries(
  sortAscending: boolean = false,
  options: { trackCache?: boolean } = {}
) {
  const firecallId = useFirecallId();
  const t = useTranslations('tagebuch');
  const [diaries, setDiaries] = useState<Diary[]>([]);
  const [diaryCounter, setDiaryCounter] = useState(1);
  const historyPathSegments = useHistoryPathSegments();
  const { crewAssignments } = useContext(FirecallContext);

  const [loaded, setLoaded] = useState(false);
  const {
    records: firecallItems,
    fromCache,
    loading: collectionLoading,
  } = useFirebaseCollectionState<FirecallItem>({
      collectionName: FIRECALL_COLLECTION_ID,
      pathSegments: [
        firecallId,
        ...historyPathSegments,
        FIRECALL_ITEMS_COLLECTION_ID,
      ],
      queryConstraints: [],
      filterFn: filterActiveItems,
      // Nur auf der Tagebuchseite selbst (Offline-Hinweis): Metadaten-
      // Änderungen kosten bei jedem Schreibvorgang einen weiteren Render.
      includeMetadataChanges: options.trackCache === true,
    });

  useEffect(() => {
    const diaries = buildDiaries(firecallItems, crewAssignments, t, sortAscending);
    (async () => {
      setDiaries(diaries);
      setDiaryCounter(diaries.length + 1);
      // Im selben Durchgang wie der Zähler, damit `loading: false` nie mit
      // dem Zähler eines leeren Einsatzes zusammenfällt.
      setLoaded(!collectionLoading);
    })();
  }, [firecallItems, sortAscending, crewAssignments, t, collectionLoading]);
  return { diaries, diaryCounter, fromCache, loading: !loaded };
}

function downloadDiaries(
  diaries: Diary[],
  t: ReturnType<typeof useTranslations<'tagebuch'>>,
) {
  const rows: any[][] = [
    [
      t('col.number'),
      t('col.date'),
      t('col.from'),
      t('col.to'),
      t('col.type'),
      t('col.info'),
      t('col.comment'),
      t('col.done'),
    ],
    ...diaries.map((d) => [
      d.nummer,
      formatTimestamp(d.datum),
      d.von,
      d.an,
      d.art,
      d.name,
      d.beschreibung,
      d.erledigt ? formatTimestamp(d.erledigt) : '',
    ]),
  ];
  downloadRowsAsCsv(rows, t('csvFilename'));
}

export interface EinsatzTagebuchOptions {
  showEditButton?: boolean;
  sortAscending?: boolean;
  /** Überschrift weglassen, wenn der Aufrufer schon eine hat. */
  hideTitle?: boolean;
}
type DiarySortField = 'nummer' | 'datum' | 'art' | 'name' | 'beschreibung';

function SortableHeader({
  label,
  field,
  activeField,
  direction,
  onClick,
}: {
  label: string;
  field: DiarySortField;
  activeField: DiarySortField;
  direction: 'asc' | 'desc';
  onClick: (field: DiarySortField) => void;
}) {
  const isActive = field === activeField;
  return (
    <Box
      onClick={() => onClick(field)}
      sx={{
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        userSelect: 'none',
        '&:hover': { opacity: 0.7 },
      }}
    >
      <b>{label}</b>
      {isActive &&
        (direction === 'asc' ? (
          <ArrowUpwardIcon sx={{ fontSize: 16 }} />
        ) : (
          <ArrowDownwardIcon sx={{ fontSize: 16 }} />
        ))}
    </Box>
  );
}

function compareDiaryField(
  a: Diary,
  b: Diary,
  field: DiarySortField,
  direction: 'asc' | 'desc'
): number {
  let result: number;
  switch (field) {
    case 'nummer':
      result = (a.nummer ?? 0) - (b.nummer ?? 0);
      break;
    case 'datum':
      // `datum` ist hier schon als „DD.MM.YYYY HH:mm:ss" formatiert und taugt
      // nicht zum Vergleich; die Nummer ist die chronologische Reihenfolge.
      result = (a.nummer ?? 0) - (b.nummer ?? 0);
      break;
    case 'art':
      result = (a.art || '').localeCompare(b.art || '');
      break;
    case 'name':
      result = (a.name || '').localeCompare(b.name || '');
      break;
    case 'beschreibung':
      result = (a.beschreibung || '').localeCompare(b.beschreibung || '');
      break;
    default:
      result = 0;
  }
  return direction === 'asc' ? result : -result;
}

export function EinsatzTagebuch({
  showEditButton = true,
  sortAscending = false,
  hideTitle = false,
}: EinsatzTagebuchOptions) {
  const t = useTranslations('tagebuch');
  const firecall = useFirecall();
  const firecallId = useFirecallId();
  const historyPathSegments = useHistoryPathSegments();
  const { diaries, diaryCounter, fromCache } = useDiaries(sortAscending, {
    trackCache: true,
  });
  const entryDialog = useDocumentEntryDialog('diary', diaryCounter);
  // Auf der Seite selbst öffnet `T` deren Dialog statt des globalen.
  useHotkey('documents.diary', entryDialog.open, showEditButton);
  const [search, setSearch] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const highlightedId = useHighlightedEntry('diary', diaries.length > 0, () => {
    // The entry asked for must not be hidden by a filter.
    setSearch('');
    setOnlyOpen(false);
  });
  const contacts = useDiaryContacts();
  // Einträge, die erst auf dem Gerät liegen — im Verlauf gibt es keine.
  const pendingIds = usePendingDocIds(
    historyPathSegments.length === 0
      ? [FIRECALL_COLLECTION_ID, firecallId, FIRECALL_ITEMS_COLLECTION_ID]
      : null,
  );
  const addEinsatzTagebuch = useFirecallItemAdd();
  const firecallItems = useFirecallItems();

  const [sortField, setSortField] = useState<DiarySortField>('datum');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(
    sortAscending ? 'asc' : 'desc'
  );

  const handleSortClick = useCallback((field: DiarySortField) => {
    if (field === sortField) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  }, [sortField]);

  const sortedDiaries = useMemo(
    () =>
      [...filterDiaries(diaries, { search, onlyOpen })].sort((a, b) =>
        compareDiaryField(a, b, sortField, sortDirection)
      ),
    [diaries, onlyOpen, search, sortField, sortDirection]
  );
  const { query, resultHtml, isQuerying } = useFirecallAIQueryStream();

  const rowSx = (e: Diary, index: number) => ({
    backgroundColor:
      e.id && e.id === highlightedId
        ? 'warning.light'
        : index % 2 === 1
          ? '#eee'
          : undefined,
    transition: 'background-color 0.6s',
  });

  const [inlineArt, setInlineArt] = useState<'M' | 'B' | 'F'>('M');
  const [inlineVon, setInlineVon] = useState('');
  const [inlineAn, setInlineAn] = useState('');
  const [inlineName, setInlineName] = useState('');
  const [inlineBeschreibung, setInlineBeschreibung] = useState('');

  const resetInlineForm = useCallback(() => {
    setInlineArt('M');
    setInlineVon('');
    setInlineAn('');
    setInlineName('');
    setInlineBeschreibung('');
  }, []);

  const handleInlineAdd = useCallback(() => {
    if (!inlineName.trim()) return;
    const newDiary: Diary = {
      type: 'diary',
      nummer: diaryCounter,
      datum: new Date().toISOString(),
      art: inlineArt,
      von: inlineVon,
      an: inlineAn,
      name: inlineName,
      beschreibung: inlineBeschreibung,
    };
    addEinsatzTagebuch(newDiary);
    resetInlineForm();
  }, [
    inlineArt,
    inlineVon,
    inlineAn,
    inlineName,
    inlineBeschreibung,
    diaryCounter,
    addEinsatzTagebuch,
    resetInlineForm,
  ]);

  const updateDescription = useCallback(async () => {
    const prompt = t('summaryPrompt', {
      name: firecall.name,
      description: firecall.description || '',
      date: formatTimestamp(firecall.date),
      entries: diaries
        .filter((d) => d.textRepresenation)
        .map((d) => d.textRepresenation)
        .join('\n'),
    });
    query(prompt);
  }, [
    diaries,
    firecall.date,
    firecall.description,
    firecall.name,
    query,
    t,
  ]);

  return (
    <>
      <Box sx={{ p: 2, m: 2 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
            mb: 2,
          }}
        >
          {hideTitle ? (
            <Box />
          ) : (
            <Typography variant="h4">{t('title')}</Typography>
          )}
          {showEditButton && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <DownloadButton
                onClick={() => downloadDiaries(diaries, t)}
                tooltip={t('downloadCsvTooltip')}
              />
              <Button
                onClick={updateDescription}
                variant="outlined"
                disabled={isQuerying}
              >
                {t('summary')}{' '}
                {isQuerying && <CircularProgress color="primary" size={20} />}
              </Button>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={entryDialog.open}
              >
                {t('newEntry')}
              </Button>
            </Box>
          )}
        </Box>

        {resultHtml && (
          <Typography>
            <span dangerouslySetInnerHTML={{ __html: resultHtml }}></span>
          </Typography>
        )}

        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 2,
            mb: 1,
            displayPrint: 'none',
          }}
        >
          <TextField
            size="small"
            type="search"
            label={t('search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ flex: '0 1 300px' }}
          />
          <Tooltip title={t('onlyOpenHint')} describeChild>
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={onlyOpen}
                  onChange={(e) => setOnlyOpen(e.target.checked)}
                />
              }
              label={t('onlyOpen')}
            />
          </Tooltip>
        </Box>

        <OfflineListHint fromCache={fromCache} empty={diaries.length === 0} />

        <Grid container>
          <Grid size={{ xs: 3, md: 2, lg: 1 }}>
            <SortableHeader label={t('col.number')} field="nummer" activeField={sortField} direction={sortDirection} onClick={handleSortClick} />
          </Grid>
          <Grid size={{ xs: 6, md: 5, lg: 2 }}>
            <SortableHeader label={t('col.date')} field="datum" activeField={sortField} direction={sortDirection} onClick={handleSortClick} />
          </Grid>
          <Grid size={{ xs: 12, md: 5, lg: 2 }}>
            <SortableHeader label={t('col.typeFromTo')} field="art" activeField={sortField} direction={sortDirection} onClick={handleSortClick} />
          </Grid>
          <Grid size={{ xs: 12, md: 5, lg: 3 }}>
            <SortableHeader label={t('col.entry')} field="name" activeField={sortField} direction={sortDirection} onClick={handleSortClick} />
          </Grid>
          <Grid size={{ xs: 12, md: 5, lg: 3 }}>
            <SortableHeader label={t('col.description')} field="beschreibung" activeField={sortField} direction={sortDirection} onClick={handleSortClick} />
          </Grid>
          <Grid size={{ xs: 12, md: 2, lg: 1 }}></Grid>

          {showEditButton && (
            <>
              <Grid
                size={{ md: 2, lg: 1 }}
                sx={{ display: { xs: 'none', md: 'block' }, py: 1 }}
              >
                {diaryCounter}
              </Grid>
              <Grid
                size={{ md: 5, lg: 2 }}
                sx={{ display: { xs: 'none', md: 'block' }, py: 1 }}
              >
                <Typography variant="body2" color="text.secondary">
                  {t('now')}
                </Typography>
              </Grid>
              <Grid
                size={{ md: 5, lg: 2 }}
                sx={{ display: { xs: 'none', md: 'flex' }, gap: 1, py: 1 }}
              >
                <FormControl size="small" sx={{ minWidth: 60 }}>
                  <Select
                    value={inlineArt}
                    onChange={(e) =>
                      setInlineArt(e.target.value as 'M' | 'B' | 'F')
                    }
                    size="small"
                  >
                    <MenuItem value="M">M</MenuItem>
                    <MenuItem value="B">B</MenuItem>
                    <MenuItem value="F">F</MenuItem>
                  </Select>
                </FormControl>
                <DiaryContactInput
                  options={contacts}
                  value={inlineVon}
                  onChange={setInlineVon}
                  sx={{ flex: 1, minWidth: 60 }}
                  textFieldProps={{ size: 'small', placeholder: t('placeholder.from') }}
                />
                <DiaryContactInput
                  options={contacts}
                  value={inlineAn}
                  onChange={setInlineAn}
                  sx={{ flex: 1, minWidth: 60 }}
                  textFieldProps={{ size: 'small', placeholder: t('placeholder.to') }}
                />
              </Grid>
              <Grid
                size={{ md: 5, lg: 3 }}
                sx={{ display: { xs: 'none', md: 'block' }, py: 1 }}
              >
                <TextField
                  size="small"
                  placeholder={t('placeholder.info')}
                  value={inlineName}
                  onChange={(e) => setInlineName(e.target.value)}
                  fullWidth
                  multiline
                  minRows={1}
                  maxRows={4}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleInlineAdd();
                    }
                  }}
                />
              </Grid>
              <Grid
                size={{ md: 5, lg: 3 }}
                sx={{ display: { xs: 'none', md: 'block' }, py: 1 }}
              >
                <TextField
                  size="small"
                  placeholder={t('placeholder.comment')}
                  value={inlineBeschreibung}
                  onChange={(e) => setInlineBeschreibung(e.target.value)}
                  fullWidth
                  multiline
                  minRows={1}
                  maxRows={4}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleInlineAdd();
                    }
                  }}
                />
              </Grid>
              <Grid
                size={{ md: 2, lg: 1 }}
                sx={{ display: { xs: 'none', md: 'block' }, py: 1 }}
              >
                <Tooltip title={t('addEntry')}>
                  <span>
                    <IconButton
                      color="primary"
                      onClick={handleInlineAdd}
                      disabled={!inlineName.trim()}
                    >
                      <AddIcon />
                    </IconButton>
                  </span>
                </Tooltip>
              </Grid>
            </>
          )}

          {sortedDiaries.length === 0 && diaries.length > 0 && (
            <Grid size={12} sx={{ py: 2 }}>
              <Typography color="text.secondary">{t('noMatch')}</Typography>
            </Grid>
          )}

          {sortedDiaries.map((e, index) => (
            <React.Fragment
              key={`tagebuch-${e.id || index}-${e.nummer}`}
            >
              <Grid
                size={{ xs: 3, md: 2, lg: 1 }}
                sx={rowSx(e, index)}
                id={e.id ? `diary-${e.id}` : undefined}
              >
                {e.nummer}
                {showEditButton && <DiaryDoneButton diary={e} />}
              </Grid>
              <Grid
                size={{ xs: 6, md: 5, lg: 2 }}
                sx={rowSx(e, index)}
              >
                {e.datum}
              </Grid>
              <Grid
                size={{ xs: 12, md: 5, lg: 2 }}
                sx={rowSx(e, index)}
              >
                {e.art} {e.von} {(e.von || e.an) && '->'} {e.an}
              </Grid>
              <Grid
                size={{ xs: 12, md: 5, lg: 3 }}
                sx={rowSx(e, index)}
              >
                <b>
                  {e.name?.split(`\n`).map((line, index) => (
                    <React.Fragment key={`title-${e.id}-${index}`}>
                      {line}
                      <br />
                    </React.Fragment>
                  ))}
                </b>
                {e.id && pendingIds.has(e.id) && <PendingSyncIcon />}
                <McpOriginChip item={e} />
              </Grid>
              <Grid
                size={{ xs: 12, md: 5, lg: 3 }}
                sx={rowSx(e, index)}
              >
                {e.beschreibung?.split('\n').map((line, index) => (
                  <React.Fragment key={`beschreibung-${e.id}-${index}`}>
                    {line}
                    <br />
                  </React.Fragment>
                ))}
                {e.erledigt && (
                  <Typography variant="caption" color="text.secondary">
                    {t('doneAt', { time: e.erledigt })}
                  </Typography>
                )}
              </Grid>
              <Grid
                size={{ xs: 12, md: 2, lg: 1 }}
                sx={rowSx(e, index)}
              >
                {showEditButton && <DiaryButtons diary={e}></DiaryButtons>}
              </Grid>
            </React.Fragment>
          ))}
        </Grid>
      </Box>

      {showEditButton && (
        <>
          <AiAssistantButton
            firecallItems={firecallItems}
            containerSx={{
              position: 'fixed',
              bottom: 80,
              right: 16,
            }}
          />
          <Fab
            color="primary"
            aria-label="add"
            sx={{ position: 'fixed', bottom: 16, right: 16 }}
            onClick={entryDialog.open}
          >
            <AddIcon />
          </Fab>
        </>
      )}

      {entryDialog.dialog}
    </>
  );
}

export default function Tagebuch({
  showEditButton = true,
  sortAscending = false,
  hideTitle = false,
}: EinsatzTagebuchOptions) {
  const firecallId = useFirecallId();
  const canEdit = useMapEditorCanEdit();
  const t = useTranslations('tagebuch');

  if (firecallId === 'unknown') {
    return (
      <Typography variant="h4" gutterBottom>
        {t('title')}
      </Typography>
    );
  }

  return (
    <EinsatzTagebuch
      showEditButton={showEditButton && canEdit}
      sortAscending={sortAscending}
      hideTitle={hideTitle}
    />
  );
}
