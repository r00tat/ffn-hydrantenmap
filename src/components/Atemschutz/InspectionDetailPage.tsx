'use client';

import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import PrintIcon from '@mui/icons-material/Print';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { findByCode, type AtemschutzGeraet } from '../../common/atemschutz';
import {
  allInspectionImages,
  calendarDay,
  checkPointsFor,
  closingError,
  formatDay,
  isOpen,
  isRated,
  type InspectedDevice,
  type InspectionChange,
} from '../../common/atemschutzInspection';
import { MANGEL_MAX_IMAGE_BYTES } from '../../common/mangel';
import { onDutyPersons } from '../../common/personal';
import useAtemschutzGeraete from '../../hooks/useAtemschutzGeraete';
import { useInspectionTypes } from '../../hooks/useAtemschutzInspections';
import useFahrtenbuchPersons from '../../hooks/useFahrtenbuchPersons';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useInspection from '../../hooks/useInspection';
import { useCan } from '../../hooks/usePermissions';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import { MangelImageError, prepareMangelImage } from '../Fahrtenbuch/compressImage';
import ImagePicker from '../Fahrtenbuch/ImagePicker';
import OnlineOnly, { useOnlineOnly } from '../site/OnlineOnly';
import AutosaveField from './AutosaveField';
import BarcodeScannerDialog from './BarcodeScannerDialog';
import GeraetAutocomplete from './GeraetAutocomplete';
import {
  closeInspection,
  deleteInspection,
  exportInspectionPdf,
  reopenInspection,
  type InspectionActionResult,
} from './inspectionActions';
import InspectionDeviceCard from './InspectionDeviceCard';
import PersonAutocomplete from './PersonAutocomplete';
import { saveInspectionPdf } from './saveInspectionPdf';
import { uploadInspectionImage } from './uploadInspectionImage';
import useInspectionError from './useInspectionError';
import useInspectionImageUrls from './useInspectionImageUrls';

/** Key of the photos that belong to the inspection itself, not to a device. */
const GENERAL = '';

const FILTERS = ['all', 'open', 'defect'] as const;
type Filter = (typeof FILTERS)[number];

const matches: Record<Filter, (device: InspectedDevice) => boolean> = {
  all: () => true,
  open: (device) => !isRated(device),
  defect: (device) => device.points.some((p) => p.result === 'defect'),
};

const inspectorKey = (groupId: string) => `atemschutz.pruefung.inspector.${groupId}`;

/**
 * One inspection on its own page. While it is open, every member of the group
 * works on it at the same time; each input is saved at once and shows up for
 * the others.
 */
export default function InspectionDetailPage({ groupId, id }: { groupId: string; id: string }) {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');
  const tImages = useTranslations('fahrtenbuch.maengel.errors');
  const errorText = useInspectionError();
  const router = useRouter();
  const { displayName, email } = useFirebaseLogin();
  const { offline, hint: offlineHint } = useOnlineOnly();
  const canManage = useCan(groupId, 'atemschutz.pruefen');

  const groupIds = useMemo(() => [groupId], [groupId]);
  const { geraete } = useAtemschutzGeraete(groupIds);
  const { types } = useInspectionTypes(groupId);
  const { activePersons } = useFahrtenbuchPersons(groupId);
  const suggestions = useMemo(
    () => onDutyPersons(activePersons).flatMap((p) => p.name?.trim() || []),
    [activePersons],
  );
  const { inspection, state, saving, submit } = useInspection(groupId, id, geraete, types);

  // Chosen per device and not taken from the login: several people share one
  // account, and an external inspector has none.
  const [chosenName, setChosenName] = useState<string | undefined>(() => {
    if (typeof window === 'undefined') return undefined;
    return window.localStorage.getItem(inspectorKey(groupId)) ?? undefined;
  });
  const inspectorName = chosenName ?? displayName ?? email ?? '';

  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [hint, setHint] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'close' | 'delete'>();
  const [uploading, setUploading] = useState<Record<string, File[]>>({});
  const { urls, loadError } = useInspectionImageUrls(
    groupId,
    id,
    inspection ? allInspectionImages(inspection) : [],
  );

  const unsaved = saving || Object.values(uploading).some((files) => files.length > 0);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  if (!inspection) {
    return (
      <Container maxWidth="md" sx={{ py: 3 }}>
        {state === 'gone' ? (
          <Alert severity="info">{errorText('inspectionGone')}</Alert>
        ) : (
          <CircularProgress />
        )}
      </Container>
    );
  }

  const open = isOpen(inspection);
  const type = types.find((entry) => entry.id === inspection.typeId);
  const listed = new Set(inspection.devices.map((d) => d.geraetId));
  const covered = geraete.filter(
    (g) => g.active !== false && checkPointsFor(type, g).length > 0,
  );
  const total = inspection.devices.length;
  const rated = inspection.devices.filter(isRated).length;
  const defects = inspection.devices.filter(matches.defect).length;

  const change = async (next: InspectionChange) => {
    setError(undefined);
    const failure = await submit(next);
    if (failure) setError(errorText(failure));
  };

  const run = async <T extends InspectionActionResult>(
    action: () => Promise<T>,
    onSuccess?: (result: T) => void | Promise<void>,
  ) => {
    setBusy(true);
    setError(undefined);
    try {
      const result = await action();
      if (!result.success) setError(errorText(result.error));
      else await onSuccess?.(result);
    } catch (err) {
      console.error('inspection action failed', err);
      setError(errorText('saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const addDevice = (geraet: AtemschutzGeraet) => {
    const geraetId = geraet.id as string;
    setSearch('');
    setHint(undefined);
    setFilter('all');
    if (listed.has(geraetId)) {
      const label = inspection.devices.find((d) => d.geraetId === geraetId)?.label ?? '';
      setHint(t('pruefung.deviceAlreadyListed', { name: label }));
      return;
    }
    void change({ kind: 'addDevice', geraetId });
  };

  const addByCode = (code: string, suggested: AtemschutzGeraet[]) => {
    const exact = findByCode(covered, code);
    const candidates = exact.length > 0 ? exact : suggested;
    if (candidates.length === 1) addDevice(candidates[0]);
    else if (candidates.length === 0) setHint(t('pruefung.deviceNotFound', { code }));
  };

  const addImages = async (key: string, files: File[]) => {
    setError(undefined);
    setUploading((prev) => ({ ...prev, [key]: files }));
    try {
      for (const file of files) {
        const path = await uploadInspectionImage(groupId, id, await prepareMangelImage(file));
        await change({ kind: 'addImage', ...(key ? { geraetId: key } : {}), path });
      }
    } catch (err) {
      console.error('inspection photo upload failed', err);
      setError(
        err instanceof MangelImageError
          ? tImages(err.reason, { name: err.fileName, size: MANGEL_MAX_IMAGE_BYTES / 1024 / 1024 })
          : errorText('uploadFailed'),
      );
    } finally {
      setUploading(({ [key]: _done, ...rest }) => rest);
    }
  };

  const requestClose = () => {
    const reason = closingError(inspection, calendarDay(new Date()));
    if (!reason) {
      setError(undefined);
      setConfirm('close');
      return;
    }
    setError(errorText(reason));
    if (reason === 'pointsIncomplete') setFilter('open');
  };

  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Stack spacing={2}>
        <div>
          <Button component={Link} href="/atemschutz/pruefungen" startIcon={<ArrowBackIcon />}>
            {t('pruefung.back')}
          </Button>
        </div>
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{ alignItems: 'center', flexWrap: 'wrap' }}
        >
          <Typography variant="h4" sx={{ flexGrow: 1 }}>
            {inspection.typeName}
          </Typography>
          {open && (
            <Typography variant="body2" color="text.secondary" role="status">
              {t(unsaved ? 'pruefung.saving' : 'pruefung.saved')}
            </Typography>
          )}
          <Chip
            color={open ? 'info' : inspection.passed ? 'success' : 'error'}
            label={t(
              open
                ? 'pruefung.statusOpen'
                : inspection.passed
                  ? 'pruefung.result.ok'
                  : 'pruefung.result.defect',
            )}
          />
        </Stack>

        {open && offline && <Alert severity="warning">{offlineHint}</Alert>}

        {open ? (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            {canManage ? (
              <TextField
                type="date"
                required
                fullWidth
                label={t('pruefung.date')}
                value={inspection.date}
                disabled={offline}
                onChange={(e) => {
                  if (e.target.value) void change({ kind: 'date', date: e.target.value });
                }}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            ) : (
              <Typography sx={{ width: '100%', alignSelf: 'center' }}>
                {`${t('pruefung.date')}: ${formatDay(inspection.date)}`}
              </Typography>
            )}
            <PersonAutocomplete
              required
              label={t('pruefung.inspectAs')}
              value={inspectorName}
              options={suggestions}
              onChange={(name) => {
                setChosenName(name);
                window.localStorage.setItem(inspectorKey(groupId), name);
              }}
            />
          </Stack>
        ) : (
          <Typography color="text.secondary">
            {[
              formatDay(inspection.date),
              inspection.closedByName &&
                `${t('pruefung.closedBy')}: ${inspection.closedByName}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
        )}

        {open && (
          <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
            <GeraetAutocomplete
              grouped
              label={t('pruefung.addDevice')}
              helperText={hint ?? t('pruefung.addDeviceHint')}
              value={search}
              geraete={covered.filter((g) => !listed.has(g.id as string))}
              disabled={offline || !type}
              onTextChange={setSearch}
              onGeraetChange={addDevice}
              onSubmit={addByCode}
            />
            <Tooltip title={t('scanner.title')}>
              <span>
                <IconButton
                  aria-label={t('scanner.title')}
                  disabled={offline || !type}
                  onClick={() => setScannerOpen(true)}
                  sx={{ mt: 1 }}
                >
                  <QrCodeScannerIcon />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        )}

        {total > 0 && (
          <Stack spacing={1}>
            {open && (
              <>
                <Typography variant="body2">{t('pruefung.progress', { rated, total })}</Typography>
                <LinearProgress variant="determinate" value={(rated / total) * 100} />
              </>
            )}
            <ToggleButtonGroup
              exclusive
              size="small"
              value={filter}
              aria-label={t('pruefung.filterLabel')}
              onChange={(_, next: Filter | null) => setFilter(next ?? 'all')}
            >
              {FILTERS.filter((key) => open || key !== 'open').map((key) => (
                <ToggleButton key={key} value={key}>
                  {t(`pruefung.filter.${key}`, {
                    count: { all: total, open: total - rated, defect: defects }[key],
                  })}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Stack>
        )}

        <div>
          {inspection.devices.filter(matches[filter]).map((device) => (
            <InspectionDeviceCard
              // Closing and reopening starts the card over with the right mode.
              key={`${device.geraetId}-${open}`}
              inspection={inspection}
              device={device}
              urls={urls}
              uploading={uploading[device.geraetId]}
              readOnly={!open}
              disabled={offline}
              canRemove={canManage || device.points.every((p) => !p.result)}
              inspectorName={inspectorName}
              onChange={change}
              onAddImages={(files) => void addImages(device.geraetId, files)}
            />
          ))}
        </div>

        {open ? (
          <AutosaveField
            fullWidth
            multiline
            minRows={2}
            label={t('pruefung.remarkGeneral')}
            value={inspection.remark ?? ''}
            disabled={offline}
            onSave={(remark) => void change({ kind: 'remark', remark })}
          />
        ) : (
          inspection.remark && <Typography>{inspection.remark}</Typography>
        )}
        {(open || !!inspection.images?.length) && (
          <ImagePicker
            images={inspection.images ?? []}
            urls={urls}
            pending={uploading[GENERAL]}
            loading={!!uploading[GENERAL]?.length}
            loadError={loadError}
            readOnly={!open}
            disabled={offline || !!uploading[GENERAL]?.length}
            onAdd={(files) => void addImages(GENERAL, files)}
            onRemove={(path) => void change({ kind: 'removeImage', path })}
          />
        )}

        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {!open && (
            <OnlineOnly>
              <Button
                variant="contained"
                startIcon={<PrintIcon />}
                disabled={busy}
                onClick={() => run(() => exportInspectionPdf(groupId, id), saveInspectionPdf)}
              >
                {t('pruefung.pdf')}
              </Button>
            </OnlineOnly>
          )}
          {canManage && (
            <>
              {open ? (
                <OnlineOnly>
                  <Button
                    variant="contained"
                    startIcon={<TaskAltIcon />}
                    disabled={busy || unsaved}
                    onClick={requestClose}
                  >
                    {t('pruefung.close')}
                  </Button>
                </OnlineOnly>
              ) : (
                <OnlineOnly>
                  <Button
                    startIcon={<EditIcon />}
                    disabled={busy}
                    onClick={() => run(() => reopenInspection(groupId, id))}
                  >
                    {t('pruefung.reopen')}
                  </Button>
                </OnlineOnly>
              )}
              <OnlineOnly>
                <Button
                  color="error"
                  startIcon={<DeleteIcon />}
                  disabled={busy}
                  onClick={() => setConfirm('delete')}
                >
                  {t('pruefung.delete')}
                </Button>
              </OnlineOnly>
            </>
          )}
        </Stack>
        {open && !canManage && (
          <Typography variant="body2" color="text.secondary">
            {t('pruefung.closeHint')}
          </Typography>
        )}
      </Stack>

      {/* Fixed on the screen: the rated device may be far away from the page end. */}
      {error && (
        <Snackbar open anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
          <Alert severity="error" variant="filled" onClose={() => setError(undefined)}>
            {error}
          </Alert>
        </Snackbar>
      )}
      {scannerOpen && (
        <BarcodeScannerDialog
          open
          geraete={covered}
          onClose={() => setScannerOpen(false)}
          onPicked={(code, geraet) => {
            if (geraet) addDevice(geraet);
            else setHint(t('pruefung.deviceNotFound', { code }));
          }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={t(`pruefung.${confirm}`)}
          text={
            confirm === 'close'
              ? t('pruefung.closeConfirm', { devices: total, defects })
              : t('pruefung.deleteConfirm', {
                  type: inspection.typeName,
                  date: formatDay(inspection.date),
                })
          }
          yes={tCommon('yes')}
          no={tCommon('no')}
          onConfirm={(confirmed) => {
            setConfirm(undefined);
            if (!confirmed) return;
            if (confirm === 'close') void run(() => closeInspection(groupId, id));
            else {
              void run(
                () => deleteInspection(groupId, id),
                () => router.push('/atemschutz/pruefungen'),
              );
            }
          }}
        />
      )}
    </Container>
  );
}
