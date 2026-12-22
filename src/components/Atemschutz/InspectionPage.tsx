'use client';

import AddIcon from '@mui/icons-material/Add';
import PrintIcon from '@mui/icons-material/Print';
import SettingsIcon from '@mui/icons-material/Settings';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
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
  formatDay,
  type Inspection,
} from '../../common/atemschutzInspection';
import { onDutyPersons } from '../../common/personal';
import useAtemschutzGeraete from '../../hooks/useAtemschutzGeraete';
import useAtemschutzInspections, {
  useInspectionTypes,
} from '../../hooks/useAtemschutzInspections';
import useFahrtenbuchGroup from '../../hooks/useFahrtenbuchGroup';
import useFahrtenbuchPersons from '../../hooks/useFahrtenbuchPersons';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { useCan } from '../../hooks/usePermissions';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import { downloadBlob } from '../firebase/download';
import GroupSwitcher from '../groups/GroupSwitcher';
import OnlineOnly from '../site/OnlineOnly';
import {
  deleteInspection,
  exportInspectionPdf,
  exportInspectionYearPdf,
  type InspectionPdfResult,
} from './inspectionActions';
import InspectionDialog from './InspectionDialog';
import InspectionDueList from './InspectionDueList';
import InspectionListItem from './InspectionListItem';
import useInspectionError from './useInspectionError';

const TABS = ['protokoll', 'faelligkeit'] as const;
const NO_GROUPS: string[] = [];

export default function InspectionPage() {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');
  const errorText = useInspectionError();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { displayName, email } = useFirebaseLogin();
  const { groups, groupId, setGroupId } = useFahrtenbuchGroup();
  const canInspect = useCan(groupId, 'atemschutz.pruefen');

  // Only the devices of this group: the proof belongs to their owner.
  const groupIds = useMemo(() => (groupId ? [groupId] : NO_GROUPS), [groupId]);
  const { geraete } = useAtemschutzGeraete(groupIds);
  const { inspections, loading } = useAtemschutzInspections(groupId);
  const { types, loaded: typesLoaded } = useInspectionTypes(groupId);
  const { activePersons } = useFahrtenbuchPersons(groupId);
  const suggestions = useMemo(
    () => onDutyPersons(activePersons).flatMap((p) => p.name?.trim() || []),
    [activePersons],
  );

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
  const visible = inspections.filter(
    (i) => i.date.startsWith(`${year}-`) && (!typeFilter || i.typeId === typeFilter),
  );
  const dueRows = useMemo(
    () => computeDueRows(geraete, types, inspections, today),
    [geraete, inspections, today, types],
  );

  const [dialog, setDialog] = useState<{ inspection?: Inspection }>();
  const [toDelete, setToDelete] = useState<Inspection>();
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

  const savePdf = async ({ pdfBase64, fileName }: InspectionPdfResult) => {
    if (!pdfBase64 || !fileName) return;
    const bytes = Uint8Array.from(atob(pdfBase64), (c) => c.charCodeAt(0));
    await downloadBlob(new Blob([bytes], { type: 'application/pdf' }), fileName);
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
                startIcon={<AddIcon />}
                // Also waits for the devices: a stored draft is matched against them.
                disabled={!typesLoaded || geraete.length === 0}
                onClick={() => setDialog({})}
              >
                {t('pruefung.add')}
              </Button>
            </OnlineOnly>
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
                onClick={() => run(() => exportInspectionYearPdf(groupId ?? '', year), savePdf)}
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
              canInspect={canInspect}
              busy={busy}
              onPdf={() =>
                run(() => exportInspectionPdf(groupId ?? '', inspection.id as string), savePdf)
              }
              onEdit={() => setDialog({ inspection })}
              onDelete={() => setToDelete(inspection)}
            />
          ))}
        </>
      )}

      {dialog && groupId && (
        <InspectionDialog
          groupId={groupId}
          inspection={dialog.inspection}
          types={types}
          geraete={geraete}
          personSuggestions={suggestions}
          defaultInspector={displayName ?? email ?? ''}
          onClose={() => setDialog(undefined)}
        />
      )}
      {toDelete && groupId && (
        <ConfirmDialog
          title={t('pruefung.delete')}
          text={t('pruefung.deleteConfirm', {
            type: toDelete.typeName,
            date: formatDay(toDelete.date),
          })}
          yes={tCommon('yes')}
          no={tCommon('no')}
          onConfirm={(confirmed) => {
            setToDelete(undefined);
            if (confirmed) void run(() => deleteInspection(groupId, toDelete.id as string));
          }}
        />
      )}
    </Container>
  );
}
