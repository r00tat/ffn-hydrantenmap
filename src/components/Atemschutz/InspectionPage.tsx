'use client';

import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PrintIcon from '@mui/icons-material/Print';
import SettingsIcon from '@mui/icons-material/Settings';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import {
  calendarDay,
  computeDueRows,
  isOpen,
} from '../../common/atemschutzInspection';
import useAtemschutzGeraete from '../../hooks/useAtemschutzGeraete';
import useAtemschutzInspections, {
  useInspectionTypes,
} from '../../hooks/useAtemschutzInspections';
import useFahrtenbuchGroup from '../../hooks/useFahrtenbuchGroup';
import { useCan } from '../../hooks/usePermissions';
import GroupSwitcher from '../groups/GroupSwitcher';
import OnlineOnly from '../site/OnlineOnly';
import { exportInspectionYearPdf, startInspection } from './inspectionActions';
import InspectionDueList from './InspectionDueList';
import InspectionListItem from './InspectionListItem';
import { saveInspectionPdf } from './saveInspectionPdf';
import useInspectionError from './useInspectionError';

const TABS = ['protokoll', 'faelligkeit'] as const;
const NO_GROUPS: string[] = [];

export default function InspectionPage() {
  const t = useTranslations('atemschutz');
  const errorText = useInspectionError();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { groups, groupId, setGroupId } = useFahrtenbuchGroup(undefined, 'atemschutz');
  const canInspect = useCan(groupId, 'atemschutz.pruefen');

  // Only the devices of this group: the proof belongs to their owner.
  const groupIds = useMemo(() => (groupId ? [groupId] : NO_GROUPS), [groupId]);
  const { geraete } = useAtemschutzGeraete(groupIds);
  const { inspections, loading } = useAtemschutzInspections(groupId);
  const { types, loaded: typesLoaded } = useInspectionTypes(groupId);

  const today = calendarDay(new Date());
  const currentYear = Number(today.slice(0, 4));
  // Filters live in the URL, as in the filling log: reload and back keep them.
  const tab = TABS.find((key) => key === searchParams.get('tab')) ?? 'protokoll';
  const year = Number(searchParams.get('jahr')) || currentYear;
  const typeFilter = searchParams.get('art') ?? '';
  const setParam = (key: string, value?: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const years = useMemo(
    () =>
      [...new Set([currentYear, year, ...inspections.map((i) => Number(i.date.slice(0, 4)))])].sort(
        (a, b) => b - a,
      ),
    [currentYear, inspections, year],
  );
  const typeOptions = useMemo(
    () =>
      new Map([
        ...inspections.map((i) => [i.typeId, i.typeName] as const),
        ...types.map((type) => [type.id, type.name] as const),
      ]),
    [inspections, types],
  );
  const running = inspections.filter(isOpen);
  const visible = inspections.filter(
    (i) =>
      !isOpen(i) &&
      i.date.startsWith(`${year}-`) && (!typeFilter || i.typeId === typeFilter),
  );
  const dueRows = useMemo(
    () => computeDueRows(geraete, types, inspections, today),
    [geraete, inspections, today, types],
  );

  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const run = async <T extends { success: boolean; error?: string }>(
    action: () => Promise<T>,
    onSuccess?: (result: T) => Promise<void>,
  ) => {
    setBusy(true);
    setError(undefined);
    try {
      const result = await action();
      if (!result.success) setError(errorText(result.error));
      else await onSuccess?.(result);
    } catch (err) {
      console.error('inspection action failed', err);
      setError(errorText((err as Error).message));
    } finally {
      setBusy(false);
    }
  };

  const start = (typeId: string) => {
    setMenuAnchor(null);
    if (!groupId) return;
    void run(
      () => startInspection(groupId, typeId),
      async ({ id }) => router.push(`/atemschutz/pruefungen/${encodeURIComponent(groupId)}/${id}`),
    );
  };

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Stack direction="row" spacing={2} useFlexGap sx={{ mb: 2, alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography variant="h4" sx={{ flexGrow: 1 }}>
          {t('pruefung.title')}
        </Typography>
        <GroupSwitcher groups={groups} value={groupId} onChange={setGroupId} />
        {canInspect && (
          <>
            <Button
              component={Link}
              href="/admin/atemschutz?tab=pruefarten"
              startIcon={<SettingsIcon />}
            >
              {t('pruefung.settingsLink')}
            </Button>
            <OnlineOnly>
              <Button
                variant="contained"
                startIcon={<PlayArrowIcon />}
                disabled={busy || !typesLoaded}
                aria-haspopup="menu"
                onClick={(e) => setMenuAnchor(e.currentTarget)}
              >
                {t('pruefung.start')}
              </Button>
            </OnlineOnly>
            <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)}>
              {types
                .filter((type) => type.active)
                .map((type) => (
                  <MenuItem key={type.id} onClick={() => start(type.id)}>
                    {type.name}
                  </MenuItem>
                ))}
            </Menu>
          </>
        )}
      </Stack>

      <Tabs
        value={tab}
        onChange={(_, next: string) => setParam('tab', next)}
        sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}
      >
        {TABS.map((key) => (
          <Tab key={key} value={key} label={t(`pruefung.tabs.${key}`)} />
        ))}
      </Tabs>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(undefined)}>
          {error}
        </Alert>
      )}

      {loading ? (
        <CircularProgress />
      ) : tab === 'faelligkeit' ? (
        <InspectionDueList rows={dueRows} />
      ) : (
        <>
          {running.length > 0 && (
            <Box sx={{ mb: 3 }}>
              <Typography variant="h6" gutterBottom>
                {t('pruefung.running')}
              </Typography>
              {running.map((inspection) => (
                <InspectionListItem
                  key={inspection.id}
                  groupId={groupId ?? ''}
                  inspection={inspection}
                />
              ))}
            </Box>
          )}
          <Stack direction="row" spacing={2} useFlexGap sx={{ mb: 2, alignItems: 'center', flexWrap: 'wrap' }}>
            <TextField
              select
              size="small"
              label={t('pruefung.year')}
              value={year}
              onChange={(e) => setParam('jahr', String(e.target.value))}
              sx={{ minWidth: 110 }}
            >
              {years.map((entry) => (
                <MenuItem key={entry} value={entry}>
                  {entry}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label={t('pruefung.type')}
              value={typeOptions.has(typeFilter) ? typeFilter : ''}
              onChange={(e) => setParam('art', e.target.value)}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
              sx={{ minWidth: 200 }}
            >
              <MenuItem value="">{t('pruefung.allTypes')}</MenuItem>
              {[...typeOptions].map(([id, name]) => (
                <MenuItem key={id} value={id}>
                  {name}
                </MenuItem>
              ))}
            </TextField>
            <OnlineOnly>
              <Button
                startIcon={<PrintIcon />}
                disabled={busy || !groupId}
                onClick={() => run(() => exportInspectionYearPdf(groupId ?? '', year), saveInspectionPdf)}
              >
                {t('pruefung.yearPdf', { year: String(year) })}
              </Button>
            </OnlineOnly>
          </Stack>
          {visible.length === 0 && (
            <Typography color="text.secondary">{t('pruefung.empty')}</Typography>
          )}
          {visible.map((inspection) => (
            <InspectionListItem
              key={inspection.id}
              groupId={groupId ?? ''}
              inspection={inspection}
            />
          ))}
        </>
      )}

    </Container>
  );
}
