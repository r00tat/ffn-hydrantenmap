'use client';

import AddIcon from '@mui/icons-material/Add';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Fab from '@mui/material/Fab';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import {
  KeyboardEvent,
  ReactNode,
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
import { filterDiaries, isOpenDiary } from './diaryFilter';
import DataTable, { DataTableColumn, useTableSort } from '../common/DataTable';
import { LogContacts, LogText, LogTime } from './LogEntryCells';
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
type DiarySortField = 'nummer' | 'datum' | 'art' | 'name';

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

  const sort = useTableSort<DiarySortField>('datum', sortAscending ? 'asc' : 'desc');

  const sortedDiaries = useMemo(
    () =>
      [...filterDiaries(diaries, { search, onlyOpen })].sort((a, b) =>
        compareDiaryField(a, b, sort.field, sort.direction)
      ),
    [diaries, onlyOpen, search, sort.field, sort.direction]
  );
  const { query, resultHtml, isQuerying } = useFirecallAIQueryStream();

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

  const typeChip = (e: Diary) => (
    <Chip
      size="small"
      variant={e.art === 'B' || e.art === 'F' ? 'filled' : 'outlined'}
      color={e.art === 'B' ? 'primary' : e.art === 'F' ? 'secondary' : 'default'}
      label={t(`type.${e.art ?? 'M'}`)}
    />
  );
  const entryText = (e: Diary) => (
    <LogText
      name={e.name}
      beschreibung={e.beschreibung}
      marks={
        <>
          {e.id && pendingIds.has(e.id) && <PendingSyncIcon />}
          <McpOriginChip item={e} />
        </>
      }
    >
      {e.erledigt && (
        <Typography variant="caption" sx={{ color: 'success.dark' }}>
          {t('doneAt', { time: e.erledigt })}
        </Typography>
      )}
    </LogText>
  );
  const entryButtons = (e: Diary) =>
    showEditButton && (
      <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
        <DiaryDoneButton diary={e} />
        <DiaryButtons diary={e} />
      </Box>
    );
  const addOnEnter = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleInlineAdd();
    }
  };
  const input = (node: ReactNode) => (showEditButton ? node : undefined);

  const columns: DataTableColumn<Diary, DiarySortField>[] = [
    {
      id: 'number',
      label: t('col.numberShort'),
      sortField: 'nummer',
      tight: true,
      render: (e) => e.nummer,
      input: input(diaryCounter),
    },
    {
      id: 'date',
      label: t('col.time'),
      sortField: 'datum',
      tight: true,
      render: (e) => <LogTime datum={e.datum} />,
      input: input(
        <Typography variant="body2" color="text.secondary">
          {t('now')}
        </Typography>,
      ),
    },
    {
      id: 'type',
      label: t('col.type'),
      sortField: 'art',
      tight: true,
      render: typeChip,
      input: input(
        <TextField
          select
          size="small"
          value={inlineArt}
          onChange={(e) => setInlineArt(e.target.value as 'M' | 'B' | 'F')}
          slotProps={{ htmlInput: { 'aria-label': t('col.type') } }}
        >
          {(['M', 'B', 'F'] as const).map((art) => (
            <MenuItem key={art} value={art}>
              {t(`type.${art}`)}
            </MenuItem>
          ))}
        </TextField>,
      ),
    },
    {
      id: 'contacts',
      label: t('col.fromTo'),
      width: '22%',
      render: (e) => <LogContacts von={e.von} an={e.an} />,
      input: input(
        <Box sx={{ display: 'flex', gap: 1 }}>
          <DiaryContactInput
            options={contacts}
            value={inlineVon}
            onChange={setInlineVon}
            sx={{ flex: 1, minWidth: 90 }}
            textFieldProps={{ size: 'small', placeholder: t('placeholder.from') }}
          />
          <DiaryContactInput
            options={contacts}
            value={inlineAn}
            onChange={setInlineAn}
            sx={{ flex: 1, minWidth: 90 }}
            textFieldProps={{ size: 'small', placeholder: t('placeholder.to') }}
          />
        </Box>,
      ),
    },
    {
      id: 'entry',
      label: t('col.entry'),
      sortField: 'name',
      render: entryText,
      input: input(
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <TextField
            size="small"
            placeholder={t('placeholder.info')}
            value={inlineName}
            onChange={(e) => setInlineName(e.target.value)}
            multiline
            maxRows={4}
            onKeyDown={addOnEnter}
            sx={{ flex: '1 1 180px' }}
          />
          <TextField
            size="small"
            placeholder={t('placeholder.comment')}
            value={inlineBeschreibung}
            onChange={(e) => setInlineBeschreibung(e.target.value)}
            multiline
            maxRows={4}
            onKeyDown={addOnEnter}
            sx={{ flex: '1 1 180px' }}
          />
        </Box>,
      ),
    },
    ...(showEditButton
      ? [
          {
            id: 'actions',
            label: '',
            tight: true,
            render: entryButtons,
            input: (
              <Box sx={{ textAlign: 'right' }}>
                <Tooltip title={t('addEntry')}>
                  <span>
                    <IconButton
                      color="primary"
                      aria-label={t('addEntry')}
                      onClick={handleInlineAdd}
                      disabled={!inlineName.trim()}
                    >
                      <AddIcon />
                    </IconButton>
                  </span>
                </Tooltip>
              </Box>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      {/* Room below, so the round button never covers the last row. */}
      <Box sx={{ p: { xs: 1, sm: 2 }, m: { xs: 0, sm: 2 }, pb: { xs: 10, sm: 10 } }}>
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

        <DataTable
          columns={columns}
          rows={sortedDiaries}
          rowKey={(e, index) => `tagebuch-${e.id || index}-${e.nummer}`}
          rowState={(e) => ({
            domId: e.id ? `diary-${e.id}` : undefined,
            highlighted: !!e.id && e.id === highlightedId,
            accent: isOpenDiary(e),
          })}
          sort={sort}
          empty={
            diaries.length > 0 && (
              <Typography color="text.secondary">{t('noMatch')}</Typography>
            )
          }
          renderCard={(e) => (
            <>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography variant="body2" color="text.secondary">
                  {e.nummer}
                </Typography>
                <LogTime datum={e.datum} />
                {typeChip(e)}
                <Box sx={{ flexGrow: 1 }} />
                {entryButtons(e)}
              </Box>
              <LogContacts von={e.von} an={e.an} />
              {entryText(e)}
            </>
          )}
        />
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
