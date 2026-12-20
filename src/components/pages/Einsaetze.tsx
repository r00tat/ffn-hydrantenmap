'use client';

import AddIcon from '@mui/icons-material/Add';
import ClearIcon from '@mui/icons-material/Clear';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import SearchIcon from '@mui/icons-material/Search';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Fab from '@mui/material/Fab';
import FormControl from '@mui/material/FormControl';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select from '@mui/material/Select';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { orderBy, where } from 'firebase/firestore';
import { useTranslations } from 'next-intl';
import { useCallback, useMemo, useState } from 'react';
import { can } from '../../common/permissions';
import { useFirecallId } from '../../hooks/useFirecall';
import { useFirebaseCollectionState } from '../../hooks/useFirebaseCollection';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { FirecallArchiveBulkActions } from '../archive/FirecallArchiveActions';
import FirecallImport from '../firebase/FirecallImport';
import { FIRECALL_COLLECTION_ID, Firecall } from '../firebase/firestore';
import EinsatzDialog from '../FirecallItems/EinsatzDialog';
import OfflineListHint from '../site/OfflineListHint';
import EinsaetzeList from './einsaetze/EinsaetzeList';
import EinsaetzeTable from './einsaetze/EinsaetzeTable';
import { filterFirecalls, FirecallYearGroup, groupFirecallsByYear } from './einsaetzeList';

const yearKey = (group: FirecallYearGroup) => String(group.year ?? 'none');

export default function Einsaetze() {
  const t = useTranslations();
  const { isAuthorized, isAdmin, groupRoles, groups, myGroups } = useFirebaseLogin();
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [einsatzDialog, setEinsatzDialog] = useState(false);
  const [groupFilter, setGroupFilter] = useState<string>('all');

  const filterFn = useCallback(
    (g: Firecall) => g.deleted === false && (groupFilter === 'all' || g.group === groupFilter),
    [groupFilter],
  );

  // const columns = useGridColumns();
  const firecallId = useFirecallId();
  const { records: einsaetze, fromCache } = useFirebaseCollectionState<Firecall>({
    // Für den Offline-Hinweis: meldet auch den Wechsel vom Cache- zum
    // Server-Stand (siehe OfflineListHint).
    includeMetadataChanges: true,
    collectionName: FIRECALL_COLLECTION_ID,
    // pathSegments: [firecallId || 'unknown', FIRECALL_ITEMS_COLLECTION_ID],
    queryConstraints: [
      where('deleted', '==', false),
      where('group', 'in', groups),
      // where('group', '==', 'ffnd'),
      orderBy('date', 'desc'),
      // where('type', '==', 'einsatz'),
      // orderBy('fw'),
      // orderBy('name'),
      // where('deleted', '!=', false),
    ],
    filterFn,
  });

  const [search, setSearch] = useState('');
  // Nur was der Benutzer selbst auf- oder zugeklappt hat. Ohne Eintrag gilt:
  // das neueste Jahr offen, ältere zu — während einer Suche alle offen,
  // damit die Treffer nicht in zugeklappten Jahren verschwinden.
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});
  const searching = search.trim() !== '';
  const changeSearch = useCallback((value: string) => {
    setSearch(value);
    setExpandedOverrides({});
    setSelected(new Set());
  }, []);
  const changeGroupFilter = useCallback((value: string) => {
    setGroupFilter(value);
    setSelected(new Set());
  }, []);
  // Auswählen (und damit archivieren) darf, wer den Einsatz verwalten darf.
  const isSelectable = useCallback(
    (einsatz: Firecall) =>
      !!einsatz.group && can({ isAdmin, groupRoles }, einsatz.group, 'gruppe.manage'),
    [isAdmin, groupRoles],
  );
  const groupName = useCallback(
    (groupId?: string) => myGroups.find((g) => g.id === groupId)?.name ?? groupId ?? '',
    [myGroups],
  );
  const showGroupColumn = groupFilter === 'all' && myGroups.length > 1;
  const toggleSelected = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const toggleAll = useCallback((ids: string[], select: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (select ? next.add(id) : next.delete(id)));
      return next;
    });
  }, []);
  const yearGroups = useMemo(
    () => groupFirecallsByYear(filterFirecalls(einsaetze, search)),
    [einsaetze, search],
  );

  const selectedFirecalls = useMemo(
    () => einsaetze.filter((f) => !!f.id && selected.has(f.id)),
    [einsaetze, selected],
  );
  const showSelection =
    isDesktop &&
    myGroups.some((g) => !!g.id && can({ isAdmin, groupRoles }, g.id, 'gruppe.manage'));

  if (!isAuthorized) {
    return <></>;
  }

  return (
    <>
      <Box sx={{ p: 2, m: 2 }}>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
            mb: 2,
          }}
        >
          <Typography variant="h4">{t('einsaetze.title')}</Typography>
          <TextField
            size="small"
            value={search}
            onChange={(e) => changeSearch(e.target.value)}
            placeholder={t('einsaetze.searchPlaceholder')}
            sx={{ width: { xs: '100%', sm: 320 } }}
            slotProps={{
              htmlInput: { 'aria-label': t('einsaetze.search') },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
                endAdornment: searching ? (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      aria-label={t('einsaetze.clearSearch')}
                      onClick={() => changeSearch('')}
                    >
                      <ClearIcon />
                    </IconButton>
                  </InputAdornment>
                ) : undefined,
              },
            }}
          />
        </Box>
        <Grid container spacing={2}>
          <Grid size={{ xs: 6 }}>
            <FirecallImport />
          </Grid>
          <Grid size={{ xs: 6 }}>
            <FormControl fullWidth variant="standard">
              <InputLabel id="firecall-group-label-choose">{t('einsaetze.groupFilter')}</InputLabel>
              <Select
                labelId="firecall-group-label-choose"
                id="firecall-item-type-choose"
                value={groupFilter}
                label={t('einsaetze.groupFilter')}
                onChange={(e) => changeGroupFilter(e.target.value)}
              >
                <MenuItem value={'all'}>{t('einsaetze.allGroups')}</MenuItem>
                {myGroups.map((group) => (
                  <MenuItem key={`group-${group.id}`} value={group.id}>
                    {group.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12 }}>
            <OfflineListHint fromCache={fromCache} empty={einsaetze.length === 0} />
          </Grid>
        </Grid>
        {selected.size > 0 && (
          <Paper
            elevation={3}
            className="t-einsaetze-bulk-bar"
            sx={{
              position: 'sticky',
              top: 8,
              zIndex: 2,
              mt: 2,
              px: 2,
              py: 1,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 2,
            }}
          >
            <Typography>{t('einsaetze.selectedCount', { count: selected.size })}</Typography>
            <Button
              size="small"
              className="t-einsaetze-clear-selection"
              onClick={() => setSelected(new Set())}
            >
              {t('einsaetze.clearSelection')}
            </Button>
            <FirecallArchiveBulkActions
              firecalls={selectedFirecalls}
              onDone={() => setSelected(new Set())}
            />
          </Paper>
        )}
        {searching && yearGroups.length === 0 && einsaetze.length > 0 && (
          <Typography color="text.secondary" sx={{ mt: 2 }}>
            {t('einsaetze.noSearchResults', { query: search.trim() })}
          </Typography>
        )}
        {yearGroups.map((group, index) => {
          const key = yearKey(group);
          const expanded = expandedOverrides[key] ?? (searching || index === 0);
          return (
            <Accordion
              key={key}
              expanded={expanded}
              onChange={(_, isExpanded) =>
                setExpandedOverrides((prev) => ({ ...prev, [key]: isExpanded }))
              }
              slotProps={{ transition: { unmountOnExit: true } }}
              sx={{ mt: 2 }}
            >
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Typography variant="h6" component="span" sx={{ mr: 2 }}>
                  {group.year ?? t('einsaetze.withoutDate')}
                </Typography>
                <Typography component="span" color="text.secondary" sx={{ alignSelf: 'center' }}>
                  {t('einsaetze.yearCount', { count: group.firecalls.length })}
                </Typography>
              </AccordionSummary>
              <AccordionDetails>
                {isDesktop ? (
                  <EinsaetzeTable
                    firecalls={group.firecalls}
                    activeFirecallId={firecallId}
                    groupName={groupName}
                    showGroupColumn={showGroupColumn}
                    isSelectable={isSelectable}
                    showSelection={showSelection}
                    selected={selected}
                    onToggle={toggleSelected}
                    onToggleAll={toggleAll}
                  />
                ) : (
                  <EinsaetzeList
                    firecalls={group.firecalls}
                    activeFirecallId={firecallId}
                    groupName={groupName}
                    showGroupColumn={showGroupColumn}
                  />
                )}
              </AccordionDetails>
            </Accordion>
          );
        })}
      </Box>
      <Fab
        color="primary"
        aria-label="add"
        sx={{ position: 'absolute', bottom: 16, right: 16 }}
        onClick={() => setEinsatzDialog(true)}
      >
        <AddIcon />
      </Fab>
      {einsatzDialog && <EinsatzDialog onClose={() => setEinsatzDialog(false)} />}
    </>
  );
}
