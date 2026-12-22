'use client';

import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { v4 as uuid } from 'uuid';
import { findByCode, geraetLabel, type AtemschutzGeraet } from '../../common/atemschutz';
import {
  calendarDay,
  checkPointsFor,
  deviceResult,
  emptyInspectedDevice,
  validateInspectionInput,
  type Inspection,
  type InspectionType,
} from '../../common/atemschutzInspection';
import { MANGEL_MAX_IMAGE_BYTES } from '../../common/mangel';
import { MangelImageError, prepareMangelImage } from '../Fahrtenbuch/compressImage';
import ImagePicker from '../Fahrtenbuch/ImagePicker';
import OnlineOnly from '../site/OnlineOnly';
import BarcodeScannerDialog from './BarcodeScannerDialog';
import GeraetAutocomplete from './GeraetAutocomplete';
import InspectionDeviceCard from './InspectionDeviceCard';
import { saveInspection } from './inspectionActions';
import {
  clearDraft,
  draftFromInspection,
  inputFromDraft,
  loadDraft,
  storeDraft,
  type InspectionDraft,
} from './inspectionDraft';
import PersonAutocomplete from './PersonAutocomplete';
import { uploadInspectionImage } from './uploadInspectionImage';
import useInspectionError from './useInspectionError';
import useInspectionImageUrls from './useInspectionImageUrls';

export interface InspectionDialogProps {
  groupId: string;
  /** Set when editing. */
  inspection?: Inspection;
  types: InspectionType[];
  geraete: AtemschutzGeraet[];
  personSuggestions: string[];
  defaultInspector: string;
  onClose: () => void;
}

/** Key of the photos that belong to the inspection itself, not to a device. */
const GENERAL = '';

export default function InspectionDialog({
  groupId,
  inspection,
  types,
  geraete,
  personSuggestions,
  defaultInspector,
  onClose,
}: InspectionDialogProps) {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');
  const tImages = useTranslations('fahrtenbuch.maengel.errors');
  const errorText = useInspectionError();
  const fullScreen = useMediaQuery(useTheme().breakpoints.down('sm'));

  const activeTypes = useMemo(() => types.filter((type) => type.active), [types]);
  const emptyDraft = (): InspectionDraft => ({
    typeId: activeTypes[0]?.id ?? '',
    date: calendarDay(new Date()),
    inspectorName: defaultInspector,
    remark: '',
    images: [],
    devices: [],
  });

  // The folder of the photos needs the id before the document exists.
  const [id] = useState(() => inspection?.id ?? uuid());
  const [restored, setRestored] = useState(() =>
    inspection ? undefined : loadDraft(groupId, types, geraete),
  );
  const [draft, setDraft] = useState<InspectionDraft>(
    () => restored ?? (inspection ? draftFromInspection(inspection) : emptyDraft()),
  );
  const [pending, setPending] = useState<Record<string, File[]>>({});
  const [search, setSearch] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [hint, setHint] = useState<string>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { urls } = useInspectionImageUrls(groupId, inspection?.id);

  useEffect(() => {
    if (!inspection && draft.devices.length > 0) storeDraft(groupId, draft);
  }, [draft, groupId, inspection]);

  const patch = (next: Partial<InspectionDraft>) => setDraft((prev) => ({ ...prev, ...next }));

  const type = types.find((entry) => entry.id === draft.typeId);
  const covered = useMemo(
    () => geraete.filter((g) => g.active !== false && checkPointsFor(type, g.typ).length > 0),
    [geraete, type],
  );
  const listed = new Set(draft.devices.map((d) => d.geraetId));

  const addDevice = (geraet: AtemschutzGeraet) => {
    setSearch('');
    if (!type) return;
    if (listed.has(geraet.id as string)) {
      setHint(t('pruefung.deviceAlreadyListed', { name: geraetLabel(geraet) }));
      return;
    }
    setHint(undefined);
    // Latest device first: it is the one in the inspector's hands.
    patch({ devices: [emptyInspectedDevice(geraet, type), ...draft.devices] });
  };

  const addByCode = (code: string, suggestions: AtemschutzGeraet[]) => {
    const exact = findByCode(covered, code);
    const candidates = exact.length > 0 ? exact : suggestions;
    if (candidates.length === 1) addDevice(candidates[0]);
    else if (candidates.length === 0) setHint(t('pruefung.deviceNotFound', { code }));
  };

  const uploadPending = async (): Promise<InspectionDraft> => {
    // Prepare all photos first, so that a rejected one stops before any upload.
    const prepared = await Promise.all(
      Object.entries(pending).map(async ([key, files]) => ({
        key,
        images: await Promise.all(files.map(prepareMangelImage)),
      })),
    );
    const uploaded = new Map<string, string[]>();
    for (const { key, images } of prepared) {
      uploaded.set(
        key,
        await Promise.all(images.map((image) => uploadInspectionImage(groupId, id, image))),
      );
    }
    const next: InspectionDraft = {
      ...draft,
      images: [...draft.images, ...(uploaded.get(GENERAL) ?? [])],
      devices: draft.devices.map((device) => {
        const images = [...(device.images ?? []), ...(uploaded.get(device.geraetId) ?? [])];
        return images.length > 0 ? { ...device, images } : device;
      }),
    };
    // Kept in the form: a failed save must not upload the same photos again.
    setDraft(next);
    setPending({});
    return next;
  };

  const handleSave = async () => {
    const [invalid] = validateInspectionInput(inputFromDraft(draft), calendarDay(new Date()));
    const incomplete = draft.devices.some((d) => d.points.some((p) => !p.result));
    if (invalid || incomplete) {
      setError(errorText(invalid ?? 'pointsIncomplete'));
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      let complete: InspectionDraft;
      try {
        complete = await uploadPending();
      } catch (err) {
        console.error('inspection photo upload failed', err);
        setError(
          err instanceof MangelImageError
            ? tImages(err.reason, {
                name: err.fileName,
                size: MANGEL_MAX_IMAGE_BYTES / 1024 / 1024,
              })
            : errorText('uploadFailed'),
        );
        return;
      }
      const result = await saveInspection(
        groupId,
        id,
        inputFromDraft(complete),
        inspection ? 'update' : 'create',
      );
      if (!result.success) {
        setError(errorText(result.error));
        return;
      }
      if (!inspection) clearDraft(groupId);
      onClose();
    } catch (err) {
      console.error('saveInspection failed', err);
      setError(errorText('saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open fullWidth maxWidth="md" fullScreen={fullScreen} onClose={saving ? undefined : onClose}>
      <DialogTitle>{t(inspection ? 'pruefung.edit' : 'pruefung.add')}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {restored && (
            <Alert
              severity="info"
              action={
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => {
                    clearDraft(groupId);
                    setRestored(undefined);
                    setDraft(emptyDraft());
                    setPending({});
                  }}
                >
                  {t('pruefung.draftDiscard')}
                </Button>
              }
            >
              {t('pruefung.draftRestored')}
            </Alert>
          )}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              select
              fullWidth
              label={t('pruefung.type')}
              value={draft.typeId}
              disabled={saving || !!inspection || draft.devices.length > 0}
              helperText={draft.devices.length > 0 ? t('pruefung.typeLocked') : undefined}
              onChange={(e) => patch({ typeId: e.target.value })}
            >
              {(inspection
                ? [{ id: inspection.typeId, name: inspection.typeName }]
                : activeTypes
              ).map((entry) => (
                <MenuItem key={entry.id} value={entry.id}>
                  {entry.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              type="date"
              fullWidth
              required
              label={t('pruefung.date')}
              value={draft.date}
              disabled={saving}
              onChange={(e) => patch({ date: e.target.value })}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </Stack>
          <PersonAutocomplete
            required
            label={t('pruefung.inspector')}
            value={draft.inspectorName}
            options={personSuggestions}
            disabled={saving}
            onChange={(inspectorName) => patch({ inspectorName })}
          />

          <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
            <GeraetAutocomplete
              label={t('pruefung.addDevice')}
              helperText={hint ?? t('pruefung.addDeviceHint')}
              value={search}
              geraete={covered.filter((g) => !listed.has(g.id as string))}
              disabled={saving || !type}
              onTextChange={setSearch}
              onGeraetChange={addDevice}
              onSubmit={addByCode}
            />
            <Tooltip title={t('scanner.title')}>
              <span>
                <IconButton
                  aria-label={t('scanner.title')}
                  disabled={saving || !type}
                  onClick={() => setScannerOpen(true)}
                  sx={{ mt: 1 }}
                >
                  <QrCodeScannerIcon />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>

          {draft.devices.map((device) => (
            <InspectionDeviceCard
              key={device.geraetId}
              device={device}
              urls={urls}
              pending={pending[device.geraetId]}
              disabled={saving}
              defectReported={inspection?.devices.some(
                (d) => d.geraetId === device.geraetId && !!d.mangelId,
              )}
              onChange={(next) =>
                setDraft((prev) => ({
                  ...prev,
                  devices: prev.devices.map((d) => (d.geraetId === next.geraetId ? next : d)),
                }))
              }
              onPendingChange={(files) =>
                setPending((prev) => ({ ...prev, [device.geraetId]: files }))
              }
              onRemove={() => {
                patch({ devices: draft.devices.filter((d) => d.geraetId !== device.geraetId) });
                setPending(({ [device.geraetId]: _removed, ...rest }) => rest);
                // The last device takes the stored draft with it.
                if (!inspection && draft.devices.length === 1) clearDraft(groupId);
              }}
            />
          ))}

          <TextField
            fullWidth
            multiline
            minRows={2}
            label={t('pruefung.remark')}
            value={draft.remark}
            disabled={saving}
            onChange={(e) => patch({ remark: e.target.value })}
          />
          <ImagePicker
            images={draft.images}
            urls={urls}
            pending={pending[GENERAL]}
            disabled={saving}
            onAdd={(files) =>
              setPending((prev) => ({ ...prev, [GENERAL]: [...(prev[GENERAL] ?? []), ...files] }))
            }
            onRemovePending={(index) =>
              setPending((prev) => ({
                ...prev,
                [GENERAL]: (prev[GENERAL] ?? []).filter((_, i) => i !== index),
              }))
            }
            onRemove={(path) => patch({ images: draft.images.filter((p) => p !== path) })}
          />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          {tCommon('cancel')}
        </Button>
        <OnlineOnly>
          <Button
            variant="contained"
            color={draft.devices.some((d) => deviceResult(d) === 'defect') ? 'warning' : 'primary'}
            disabled={saving}
            onClick={handleSave}
          >
            {tCommon('save')}
          </Button>
        </OnlineOnly>
      </DialogActions>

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
    </Dialog>
  );
}
