'use client';

import AddIcon from '@mui/icons-material/Add';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import TabContext from '@mui/lab/TabContext';
import TabList from '@mui/lab/TabList';
import TabPanel from '@mui/lab/TabPanel';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Fab from '@mui/material/Fab';
import FormControl from '@mui/material/FormControl';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Tab from '@mui/material/Tab';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { where } from 'firebase/firestore';
import moment from 'moment';
import { useTranslations } from 'next-intl';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  dateTimeFormat,
  formatTimestamp,
  parseTimestamp,
} from '../../common/time-format';
import { useFirebaseCollectionState } from '../../hooks/useFirebaseCollection';
import { useFirecallId } from '../../hooks/useFirecall';
import useFirecallItemAdd from '../../hooks/useFirecallItemAdd';
import useFirecallItemUpdate from '../../hooks/useFirecallItemUpdate';
import {
  useHistoryPathSegments,
  useMapEditorCanEdit,
} from '../../hooks/useMapEditor';
import DeleteFirecallItemDialog from '../FirecallItems/DeleteFirecallItemDialog';
import FirecallItemUpdateDialog from '../FirecallItems/FirecallItemUpdateDialog';
import { downloadRowsAsCsv } from '../firebase/download';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  GeschaeftsbuchEintrag,
  filterActiveItems,
} from '../firebase/firestore';
import { DownloadButton } from '../inputs/DownloadButton';
import McpOriginChip from '../mcp/McpOriginChip';
import { useHotkey } from '../hotkeys/HotkeyProvider';
import useHighlightedEntry from '../hotkeys/useHighlightedEntry';
import DataTable, {
  DataTableColumn,
  TableSort,
  useTableSort,
} from '../common/DataTable';
import { LogContacts, LogText, LogTime } from './LogEntryCells';
import { useDocumentEntryDialog } from './useDocumentEntryDialog';

interface GbDisplay extends GeschaeftsbuchEintrag {
  einaus: string;
}

export function useGeschaeftsbuchEintraege(sortAscending: boolean = false) {
  const firecallId = useFirecallId();
  const t = useTranslations('geschaeftsbuch');

  const [eintraege, setGeschaeftsbuchEintraege] = useState<GbDisplay[]>([]);
  const [diaryCounter, setDiaryCounter] = useState(1);
  const historyPathSegments = useHistoryPathSegments();

  const [loaded, setLoaded] = useState(false);
  const { records: firecallItems, loading: collectionLoading } =
    useFirebaseCollectionState<GeschaeftsbuchEintrag>({
    collectionName: FIRECALL_COLLECTION_ID,
    pathSegments: [
      firecallId,
      ...historyPathSegments,
      FIRECALL_ITEMS_COLLECTION_ID,
    ],
    queryConstraints: [where('type', '==', 'gb')],
    // queryConstraints: [],
    filterFn: filterActiveItems,
  });

  useEffect(() => {
    const diaries = firecallItems
      .map((a) => {
        const m = parseTimestamp(a.datum);
        if (m) {
          a.datum = m.format();
        } else {
          a.datum = new Date().toISOString();
        }
        return a;
      })
      .sort((a, b) =>
        sortAscending
          ? a.datum.localeCompare(b.datum)
          : b.datum.localeCompare(a.datum)
      )
      .map((a) => ({
        ...a,
        datum: moment(a.datum).format(dateTimeFormat),
        editable: true,
        einaus: a.ausgehend ? t('outgoing') : t('incoming'),
      }));
    (async () => {
      setGeschaeftsbuchEintraege(diaries);
      setDiaryCounter(diaries.length + 1);
      // Wie in `useDiaries`: erst fertig, wenn der Zähler zum Stand passt.
      setLoaded(!collectionLoading);
    })();
  }, [firecallItems, sortAscending, t, collectionLoading]);
  return { eintraege, diaryCounter, loading: !loaded };
}

export function DiaryButtons({
  diary,
  funktion,
}: {
  diary: GeschaeftsbuchEintrag;
  funktion?: string;
}) {
  const t = useTranslations('geschaeftsbuch');
  const [displayUpdateDialog, setDisplayUpdateDialog] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(false);
  const updateItem = useFirecallItemUpdate();
  const isGelesen =
    funktion !== undefined &&
    (diary.gelesen || '')
      .toLowerCase()
      .split(/ *, */)
      .includes(funktion?.toLowerCase());

  return (
    <>
      {diary.editable && (
        <>
          {funktion && (
            <>
              {isGelesen && (
                <Tooltip title={t('read')}>
                  <CheckBoxIcon color="success" fontSize="small" />
                </Tooltip>
              )}

              {!isGelesen && (
                <Tooltip title={t('markRead')}>
                  <IconButton
                    size="small"
                    onClick={() => {
                      updateItem({
                        ...diary,
                        gelesen: [
                          ...(diary.gelesen || '').split(/ *, */),
                          funktion,
                        ].join(','),
                      } as GeschaeftsbuchEintrag);
                    }}
                  >
                    <CheckBoxIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
            </>
          )}
          <Tooltip title={t('edit', { name: diary.name })}>
            <IconButton
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                setDisplayUpdateDialog(true);
              }}
            >
              <EditIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title={t('delete', { name: diary.name })}>
            <IconButton
              size="small"
              color="warning"
              onClick={(e) => {
                e.stopPropagation();
                setDeleteDialog(true);
              }}
            >
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          {displayUpdateDialog && (
            <FirecallItemUpdateDialog
              allowTypeChange={false}
              item={diary}
              callback={() => {
                setDisplayUpdateDialog(false);
              }}
            />
          )}

          {deleteDialog && (
            <DeleteFirecallItemDialog
              item={diary.original || diary}
              callback={() => {
                setDeleteDialog(false);
              }}
            />
          )}
        </>
      )}
    </>
  );
}

function downloadGb(
  eintraege: GbDisplay[],
  t: ReturnType<typeof useTranslations<'geschaeftsbuch'>>,
) {
  const rows: any[][] = [
    [
      t('col.number'),
      t('col.date'),
      t('col.inOut'),
      t('col.from'),
      t('col.to'),
      t('col.type'),
      t('col.info'),
      t('col.comment'),
      t('col.marking'),
      t('col.done'),
    ],
    ...eintraege.map((d) => [
      d.nummer,
      formatTimestamp(parseTimestamp(d.datum)?.toDate()),
      d.einaus,
      d.von,
      d.an,
      // d.art,
      d.name,
      d.beschreibung,
      // d.erledigt ? formatTimestamp(d.erledigt) : '',
      d.weiterleitung || '',
      d.erledigt != ''
        ? formatTimestamp(parseTimestamp(d.datum)?.toDate())
        : '',
    ]),
  ];
  downloadRowsAsCsv(rows, t('csvFilename'));
}

type GbSortField = 'nummer' | 'datum' | 'einaus' | 'name' | 'erledigt';

function compareGbField(
  a: GbDisplay,
  b: GbDisplay,
  field: GbSortField,
  direction: 'asc' | 'desc'
): number {
  let result: number;
  switch (field) {
    case 'nummer':
      result = (a.nummer ?? 0) - (b.nummer ?? 0);
      break;
    case 'datum':
      // `datum` is formatted with the day first and would sort by day.
      result =
        (parseTimestamp(a.datum)?.valueOf() ?? 0) -
        (parseTimestamp(b.datum)?.valueOf() ?? 0);
      break;
    case 'einaus':
      result = (a.einaus || '').localeCompare(b.einaus || '');
      break;
    case 'name':
      result = (a.name || '').localeCompare(b.name || '');
      break;
    case 'erledigt':
      result = (a.erledigt || '').localeCompare(b.erledigt || '');
      break;
    default:
      result = 0;
  }
  return direction === 'asc' ? result : -result;
}

function GbEntries({
  eintraege,
  showEditButton,
  funktion,
  sort,
  highlightedId,
}: {
  eintraege: GbDisplay[];
  showEditButton?: boolean;
  funktion?: string;
  sort: TableSort<GbSortField>;
  /** Nur im Reiter „Alle“: Zeile mit Anker für die Suche. */
  highlightedId?: string;
}) {
  const t = useTranslations('geschaeftsbuch.col');
  const sortedEintraege = useMemo(
    () =>
      [...eintraege].sort((a, b) =>
        compareGbField(a, b, sort.field, sort.direction)
      ),
    [eintraege, sort.field, sort.direction]
  );

  const directionChip = (e: GbDisplay) => (
    <Chip
      size="small"
      variant={e.ausgehend ? 'filled' : 'outlined'}
      color={e.ausgehend ? 'primary' : 'default'}
      label={e.einaus}
    />
  );
  const entryText = (e: GbDisplay) => (
    <LogText
      name={e.name}
      beschreibung={e.beschreibung}
      marks={<McpOriginChip item={e} />}
    >
      {e.weiterleitung && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
          {e.weiterleitung
            .split(/ *, */)
            .filter(Boolean)
            .map((target) => (
              <Chip key={target} size="small" variant="outlined" label={target} />
            ))}
        </Box>
      )}
    </LogText>
  );
  const entryButtons = (e: GbDisplay) =>
    showEditButton && (
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
        <DiaryButtons diary={e} funktion={funktion} />
      </Box>
    );

  const columns: DataTableColumn<GbDisplay, GbSortField>[] = [
    {
      id: 'number',
      label: t('numberShort'),
      sortField: 'nummer',
      tight: true,
      render: (e) => e.nummer,
    },
    {
      id: 'date',
      label: t('time'),
      sortField: 'datum',
      tight: true,
      render: (e) => <LogTime datum={e.datum} />,
    },
    {
      id: 'direction',
      label: t('inOut'),
      sortField: 'einaus',
      tight: true,
      render: directionChip,
    },
    {
      id: 'contacts',
      label: t('fromTo'),
      width: '20%',
      render: (e) => <LogContacts von={e.von} an={e.an} />,
    },
    { id: 'entry', label: t('entry'), sortField: 'name', render: entryText },
    {
      id: 'done',
      label: t('done'),
      sortField: 'erledigt',
      tight: true,
      render: (e) => e.erledigt && <LogTime datum={formatTimestamp(e.erledigt)} />,
    },
    ...(showEditButton
      ? [{ id: 'actions', label: '', tight: true, render: entryButtons }]
      : []),
  ];

  return (
    <DataTable
      columns={columns}
      rows={sortedEintraege}
      rowKey={(e) => `gb-${e.id}`}
      rowState={(e) => ({
        domId: highlightedId !== undefined && e.id ? `gb-${e.id}` : undefined,
        highlighted: highlightedId !== undefined && e.id === highlightedId,
      })}
      sort={sort}
      renderCard={(e) => (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {e.nummer}
            </Typography>
            <LogTime datum={e.datum} />
            {directionChip(e)}
            <Box sx={{ flexGrow: 1 }} />
            {entryButtons(e)}
          </Box>
          <LogContacts von={e.von} an={e.an} />
          {entryText(e)}
          {e.erledigt && (
            <Typography variant="caption" sx={{ color: 'success.dark' }}>
              {t('done')}: {formatTimestamp(e.erledigt)}
            </Typography>
          )}
        </>
      )}
    />
  );
}

const sFunktionKeys = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'] as const;

export interface GeschaeftsbuchOptions {
  showEditButton?: boolean;
  sortAscending?: boolean;
}
export default function Geschaeftsbuch({
  showEditButton = true,
  sortAscending = false,
}: GeschaeftsbuchOptions) {
  const t = useTranslations('geschaeftsbuch');
  const { eintraege, diaryCounter } = useGeschaeftsbuchEintraege(sortAscending);
  const canEdit = useMapEditorCanEdit();
  const entryDialog = useDocumentEntryDialog('gb', diaryCounter);
  // Auf der Seite selbst öffnet `G` deren Dialog statt des globalen.
  useHotkey('documents.geschaeftsbuch', entryDialog.open, showEditButton && canEdit);

  const addFirecallGb = useFirecallItemAdd();

  const [inlineAusgehend, setInlineAusgehend] = useState(false);
  const [inlineVon, setInlineVon] = useState('');
  const [inlineAn, setInlineAn] = useState('');
  const [inlineName, setInlineName] = useState('');
  const [inlineBeschreibung, setInlineBeschreibung] = useState('');
  const [inlineWeiterleitung, setInlineWeiterleitung] = useState('');

  const resetInlineForm = useCallback(() => {
    setInlineAusgehend(false);
    setInlineVon('');
    setInlineAn('');
    setInlineName('');
    setInlineBeschreibung('');
    setInlineWeiterleitung('');
  }, []);

  const handleInlineAdd = useCallback(() => {
    if (!inlineName.trim()) return;
    const newEntry: GeschaeftsbuchEintrag = {
      type: 'gb',
      nummer: diaryCounter,
      datum: new Date().toISOString(),
      ausgehend: inlineAusgehend,
      von: inlineVon,
      an: inlineAn,
      name: inlineName,
      beschreibung: inlineBeschreibung,
      weiterleitung: inlineWeiterleitung,
    };
    addFirecallGb(newEntry);
    resetInlineForm();
  }, [
    inlineAusgehend,
    inlineVon,
    inlineAn,
    inlineName,
    inlineBeschreibung,
    inlineWeiterleitung,
    diaryCounter,
    addFirecallGb,
    resetInlineForm,
  ]);


  const sort = useTableSort<GbSortField>('datum', sortAscending ? 'asc' : 'desc');

  const [tabValue, setTabValue] = React.useState('all');
  const highlightedId = useHighlightedEntry('gb', eintraege.length > 0, () =>
    setTabValue('all'),
  );

  const handleTabSelect = (event: React.SyntheticEvent, newValue: string) => {
    setTabValue(newValue);
  };

  return (
    <>
      {/* Room below, so the round button never covers the last row. */}
      <Box sx={{ p: { xs: 1, sm: 2 }, m: { xs: 0, sm: 2 }, pb: { xs: 10, sm: 10 } }}>
        <Typography variant="h4" gutterBottom>
          {t('title')}{' '}
          <DownloadButton
            onClick={() => downloadGb(eintraege, t)}
            tooltip={t('downloadCsvTooltip')}
          />
        </Typography>
        {/* <GeschaeftsbuchAdd /> */}

        {showEditButton && canEdit && (
          <Grid container sx={{ py: 1, alignItems: 'center' }}>
            <Grid
              size={{ xs: 2, md: 2, lg: 1 }}
              sx={{ py: 1 }}
            >
              {diaryCounter}
            </Grid>
            <Grid
              size={{ xs: 10, md: 6, lg: 3 }}
              sx={{ display: 'flex', gap: 1, py: 1 }}
            >
              <FormControl size="small" sx={{ minWidth: 80 }}>
                <Select
                  value={inlineAusgehend ? 'aus' : 'ein'}
                  onChange={(e) =>
                    setInlineAusgehend(e.target.value === 'aus')
                  }
                  size="small"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleInlineAdd();
                    }
                  }}
                >
                  <MenuItem value="ein">{t('in')}</MenuItem>
                  <MenuItem value="aus">{t('out')}</MenuItem>
                </Select>
              </FormControl>
              <TextField
                size="small"
                placeholder={t('placeholder.from')}
                value={inlineVon}
                onChange={(e) => setInlineVon(e.target.value)}
                sx={{ flex: 1, minWidth: 60 }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleInlineAdd();
                  }
                }}
              />
              <TextField
                size="small"
                placeholder={t('placeholder.to')}
                value={inlineAn}
                onChange={(e) => setInlineAn(e.target.value)}
                sx={{ flex: 1, minWidth: 60 }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleInlineAdd();
                  }
                }}
              />
            </Grid>
            <Grid
              size={{ xs: 12, md: 4, lg: 2 }}
              sx={{ py: 1 }}
            >
              <TextField
                size="small"
                placeholder={t('placeholder.info')}
                value={inlineName}
                onChange={(e) => setInlineName(e.target.value)}
                fullWidth
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleInlineAdd();
                  }
                }}
              />
            </Grid>
            <Grid
              size={{ xs: 12, md: 5, lg: 3 }}
              sx={{ py: 1 }}
            >
              <TextField
                size="small"
                placeholder={t('placeholder.comment')}
                value={inlineBeschreibung}
                onChange={(e) => setInlineBeschreibung(e.target.value)}
                fullWidth
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleInlineAdd();
                  }
                }}
              />
            </Grid>
            <Grid
              size={{ xs: 8, md: 5, lg: 2 }}
              sx={{ py: 1 }}
            >
              <TextField
                size="small"
                placeholder={t('placeholder.marking')}
                value={inlineWeiterleitung}
                onChange={(e) => setInlineWeiterleitung(e.target.value)}
                fullWidth
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleInlineAdd();
                  }
                }}
              />
            </Grid>
            <Grid
              size={{ xs: 4, md: 2, lg: 1 }}
              sx={{ py: 1 }}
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
          </Grid>
        )}

        <TabContext value={tabValue}>
          <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
            <TabList
              onChange={handleTabSelect}
              aria-label={t('tabAria')}
            >
              <Tab label={t('tabAll')} value="all" />
              {sFunktionKeys.map((key) => (
                <Tab
                  label={`${key} ${t(`sFunctions.${key}`)}`}
                  value={key}
                  key={`s-function-tab-${key}`}
                />
              ))}
            </TabList>
          </Box>

          <TabPanel value="all" sx={{ px: 0 }}>
            <GbEntries
              highlightedId={highlightedId ?? ''}
              eintraege={eintraege}
              showEditButton={showEditButton && canEdit}
              sort={sort}
            />
          </TabPanel>
          {sFunktionKeys.map((key) => (
            <TabPanel value={key} key={key} sx={{ px: 0 }}>
              <GbEntries
                eintraege={eintraege.filter(
                  (e) =>
                    e.weiterleitung &&
                    e?.weiterleitung
                      .toLowerCase()
                      .split(/ *, */)
                      .indexOf(key.toLowerCase()) > -1
                )}
                showEditButton={showEditButton && canEdit}
                funktion={key}
                sort={sort}
              />
            </TabPanel>
          ))}
        </TabContext>
      </Box>
      {showEditButton && canEdit && (
        <Fab
          color="primary"
          aria-label="add"
          sx={{ position: 'fixed', bottom: 16, right: 16 }}
          onClick={entryDialog.open}
        >
          <AddIcon />
        </Fab>
      )}
      {entryDialog.dialog}
    </>
  );
}
