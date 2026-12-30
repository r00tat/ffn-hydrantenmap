import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CloseIcon from '@mui/icons-material/Close';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteIcon from '@mui/icons-material/Delete';
import SaveIcon from '@mui/icons-material/Save';
import VerticalAlignBottomIcon from '@mui/icons-material/VerticalAlignBottom';
import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StorageReference } from 'firebase/storage';
import { arrayUnion, doc, where } from 'firebase/firestore';
import { useTranslations } from 'next-intl';
import { setDocLocal } from '../../lib/firestoreClient';
import copyAndSaveFirecallItems from '../../hooks/copyLayer';
import { useFirecallId } from '../../hooks/useFirecall';
import useFirebaseCollection from '../../hooks/useFirebaseCollection';
import { useFirecallLayers } from '../../hooks/useFirecallLayers';
import { useHistoryPathSegments } from '../../hooks/useMapEditor';
import useZOrderActions from '../../hooks/useZOrderActions';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import { firestore } from '../firebase/firebase';
import FileUploader from '../inputs/FileUploader';
import AttachmentGallery from '../inputs/AttachmentGallery';
import { useSnackbar } from '../providers/SnackbarProvider';
import {
  DataSchemaField,
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  FirecallItem,
  HeatmapConfig,
  filterDisplayableItems,
} from '../firebase/firestore';
import { changeItemType, getItemInstance } from './elements';
import { FirecallItemBase } from './elements/FirecallItemBase';
import DataSchemaEditor from './DataSchemaEditor';
import FirecallItemFields from './FirecallItemFields';
import FirecallItemTypeSelect from './FirecallItemTypeSelect';
import HeatmapSettings from './HeatmapSettings';
import ItemTimestamps from './ItemTimestamps';
import { resolveLabelFields } from '../../common/labelFields';
import { computeAllFields } from '../../common/computeFieldValue';
import ItemDataFields, { ItemDataFieldsHandle } from './ItemDataFields';
import VehicleCrewSection from './VehicleCrewSection';
import VehicleUnitSelect from './VehicleUnitSelect';
import VehicleQuickAddChips from './VehicleQuickAddChips';
import { catalogueKategorie } from '../../common/vehicle-utils';
import { useKostenersatzVehicles } from '../../hooks/useKostenersatzVehicles';
import { platoonName, splitVehicleNames } from '../pages/quick-add-utils';

/** One number cannot belong to several vehicles. */
const PER_VEHICLE_FIELDS = ['besatzung', 'ats'] as const;

export interface CloseMultipleOptions {
  /** Put the vehicles under the platoon of this name. */
  platoonName?: string;
}

export interface FirecallItemDialogOptions {
  onClose: (item?: FirecallItem) => void;
  onCloseMultiple?: (
    items: FirecallItem[],
    options?: CloseMultipleOptions,
  ) => void;
  item?: FirecallItem;
  allowTypeChange?: boolean;
  type?: string;
  autoFocusField?: string;
}

export default function FirecallItemDialog({
  onClose,
  onCloseMultiple,
  item: itemDefault,
  allowTypeChange = true,
  type: itemType,
  autoFocusField,
}: FirecallItemDialogOptions) {
  const firecallId = useFirecallId();
  const layers = useFirecallLayers();
  const showSnackbar = useSnackbar();
  const t = useTranslations();
  const [open, setOpen] = useState(true);
  const [uploadedRefs, setUploadedRefs] = useState<StorageReference[]>([]);
  const dataFieldsRef = useRef<ItemDataFieldsHandle>(null);
  const [item, setFirecallItem] = useState<FirecallItemBase>(
    getItemInstance({
      type: itemType,
      ...itemDefault,
      datum: itemDefault?.datum || new Date().toISOString(),
    } as FirecallItem),
  );
  const [initialPosition] = useState({ lat: item.lat, lng: item.lng });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [quickAddSelected, setQuickAddSelected] = useState<string[]>([]);
  // Several vehicles at once: put them under a platoon of their brigade.
  const [asPlatoon, setAsPlatoon] = useState(false);
  const { vehicles: catalogue } = useKostenersatzVehicles();
  const historyPathSegments = useHistoryPathSegments();

  // Load siblings for z-order operations (only when editing existing items)
  const layerFilter = item.layer || '';
  const queryConstraints = useMemo(
    () => (layerFilter ? [where('layer', '==', layerFilter)] : []),
    [layerFilter],
  );
  const filterFn = useMemo(
    () =>
      layerFilter
        ? filterDisplayableItems
        : (e: FirecallItem) =>
            (e.layer === undefined || e.layer === '') &&
            filterDisplayableItems(e),
    [layerFilter],
  );
  const siblings = useFirebaseCollection<FirecallItem>({
    collectionName: FIRECALL_COLLECTION_ID,
    queryConstraints,
    pathSegments: [
      firecallId,
      ...historyPathSegments,
      FIRECALL_ITEMS_COLLECTION_ID,
    ],
    filterFn,
  });

  const {
    handleBringToFront,
    handleSendToBack,
    handleBringForward,
    handleSendBackward,
  } = useZOrderActions(item.data(), siblings, (newZIndex) => {
    setFirecallItem((prev) => prev.copy().set('zIndex', newZIndex));
  });

  const setItemField = useCallback((field: string, value: any) => {
    setFirecallItem((prev) => prev.copy().set(field, value));
  }, []);

  const onHeatmapChange = useCallback(
    (config: HeatmapConfig | undefined) =>
      setItemField('heatmapConfig', config),
    [setItemField],
  );

  // The checkboxes show what is on the map: ticking one turns the labels of the
  // layer on, unticking the last one turns them off.
  const onLabelKeysChange = useCallback(
    (keys: string[]) => {
      setItemField('labelFields', keys);
      setItemField('showLabels', keys.length > 0 ? 'true' : 'false');
    },
    [setItemField],
  );

  const handleTypeChange = useCallback((type: string) => {
    setFirecallItem((prev) => changeItemType(prev, type));
  }, []);

  const isUpload = item.type === 'upload';
  const isExistingItem = !!item.id;
  const isNewVehicle = item.type === 'vehicle' && !isExistingItem;
  const canSave = true;

  // "RLF, TLF, MTF" is three vehicles, as in the quick entry of the resources.
  const vehicleNames = useMemo(
    () => (isNewVehicle && onCloseMultiple ? splitVehicleNames(item.name) : []),
    [isNewVehicle, onCloseMultiple, item.name],
  );
  const multiple = vehicleNames.length > 1;
  const brigade = (item.get<string>('fw') || '').trim();

  const existingVehicleNames = useMemo(
    () =>
      siblings
        .filter(
          (s) => s.type === 'vehicle' && (s as any).fw === 'Neusiedl am See',
        )
        .map((s) => s.name),
    [siblings],
  );

  const handleQuickAddToggle = useCallback((vehicleName: string) => {
    setQuickAddSelected((prev) =>
      prev.includes(vehicleName)
        ? prev.filter((n) => n !== vehicleName)
        : [...prev, vehicleName],
    );
  }, []);

  const handleQuickAddSubmit = useCallback(() => {
    if (quickAddSelected.length === 0 || !onCloseMultiple) return;
    const items: FirecallItem[] = quickAddSelected.map(
      (name) =>
        ({
          type: 'vehicle',
          name,
          ...catalogueKategorie(catalogue, name),
          fw: 'Neusiedl am See',
          datum: new Date().toISOString(),
          layer: item.layer || '',
        }) as FirecallItem,
    );
    setOpen(false);
    onCloseMultiple(items);
  }, [quickAddSelected, onCloseMultiple, item.layer, catalogue]);

  const handleFileUploadComplete = useCallback(
    async (refs: StorageReference[]) => {
      try {
        const uris = refs.map((r) => r.toString());
        setDocLocal(
          doc(firestore, FIRECALL_COLLECTION_ID, firecallId),
          { attachments: arrayUnion(...uris) },
          { merge: true },
        );
        setUploadedRefs((prev) => [...prev, ...refs]);
        showSnackbar(
          refs.length > 1
            ? t('firecallItem.filesUploadedPlural', { count: refs.length })
            : t('firecallItem.filesUploaded', { count: refs.length }),
          'success',
        );
        setCountdown(5);
      } catch (err) {
        console.error('Failed to save attachments', err);
        showSnackbar(t('firecallItem.attachmentSaveError'), 'error');
      }
    },
    [firecallId, showSnackbar, t],
  );

  useEffect(() => {
    if (countdown === null || countdown <= 0) return;
    const timer = setTimeout(() => {
      setCountdown((prev) => {
        if (prev === null) return null;
        const next = prev - 1;
        if (next <= 0) {
          // Schedule close outside of setState to avoid cascading renders
          queueMicrotask(() => {
            setOpen(false);
            onClose();
          });
        }
        return next;
      });
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown, onClose]);

  const handleSave = useCallback(async () => {
    if (!canSave) return;
    const flushedFieldData = dataFieldsRef.current?.flush();
    const data = item.filteredData();
    const severalNames = multiple ? vehicleNames : undefined;

    // Auto-generate name if empty
    if (!data.name?.trim()) {
      const typeName = item.markerName();
      const sameTypeSiblings = siblings.filter(
        (s) => s.type === item.type && s.id !== item.id,
      );
      data.name = `${typeName} ${sameTypeSiblings.length + 1}`;
    }

    let finalFieldData = flushedFieldData || data.fieldData || {};

    // Compute formula-based fields for non-layer items
    if (data.type !== 'layer' && data.layer) {
      const layerSchema = layers[data.layer]?.dataSchema;
      if (layerSchema) {
        const computed = await computeAllFields(finalFieldData, layerSchema);
        finalFieldData = { ...finalFieldData, ...computed };
      }
    }

    const saveItem = { ...data, fieldData: finalFieldData };
    setOpen(false);

    if (severalNames && onCloseMultiple) {
      const shared: Record<string, unknown> = { ...saveItem };
      for (const field of PER_VEHICLE_FIELDS) delete shared[field];
      // Untouched, the position is only the default of the class: leave the
      // choice to the map.
      if (item.lat === initialPosition.lat && item.lng === initialPosition.lng) {
        delete shared.lat;
        delete shared.lng;
      }
      onCloseMultiple(
        severalNames.map(
          (name) =>
            ({
              ...shared,
              name,
              ...(shared.kategorie ? {} : catalogueKategorie(catalogue, name)),
            }) as FirecallItem,
        ),
        {
          platoonName: asPlatoon && brigade ? platoonName(brigade) : undefined,
        },
      );
      return;
    }
    onClose(saveItem);
  }, [
    asPlatoon,
    brigade,
    canSave,
    catalogue,
    initialPosition,
    item,
    layers,
    multiple,
    onClose,
    onCloseMultiple,
    siblings,
    vehicleNames,
  ]);

  return (
    <>
      <Dialog
        open={open}
        onClose={() => onClose()}
        onKeyDown={(e) => {
          const target = e.target as HTMLElement;
          const isTextarea = target.tagName === 'TEXTAREA';
          if (
            e.key === 'Enter' &&
            !e.shiftKey &&
            !isTextarea &&
            canSave &&
            !isUpload
          ) {
            e.preventDefault();
            handleSave();
          }
        }}
      >
        <DialogTitle sx={{ pr: 4 }}>
          {isUpload ? (
            <>{t('firecallItem.uploadTitle')}</>
          ) : item.id ? (
            <>{t('firecallItem.editTitle', { name: item.markerName() })}</>
          ) : (
            <>{t('firecallItem.addTitle', { name: item.markerName() })}</>
          )}
          <IconButton
            aria-label={t('common.cancel')}
            onClick={() => {
              setOpen(false);
              onClose();
            }}
            size="large"
            sx={{ position: 'absolute', right: 8, top: 8 }}
          >
            <CloseIcon fontSize="medium" />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {isUpload
              ? t('firecallItem.uploadDescription')
              : item.dialogText()}
          </DialogContentText>
          {allowTypeChange && (
            <FirecallItemTypeSelect
              value={item.type}
              onChange={handleTypeChange}
            />
          )}
          {isUpload ? (
            <Box sx={{ mt: 2 }}>
              <FileUploader
                onFileUploadComplete={handleFileUploadComplete}
                offlineTarget={{
                  docPath: `${FIRECALL_COLLECTION_ID}/${firecallId}`,
                  field: 'attachments',
                }}
              />
              {uploadedRefs.length > 0 && (
                <Box sx={{ mt: 2 }}>
                  <AttachmentGallery
                    urls={uploadedRefs.map((r) => r.toString())}
                    tileSize={96}
                  />
                </Box>
              )}
              {countdown !== null && (
                <Typography sx={{ mt: 2 }} color="text.secondary">
                  {t('firecallItem.closeIn', { seconds: countdown })}
                </Typography>
              )}
            </Box>
          ) : (
            <>
              {isNewVehicle && onCloseMultiple && (
                <VehicleQuickAddChips
                  selectedNames={quickAddSelected}
                  existingNames={existingVehicleNames}
                  onToggle={handleQuickAddToggle}
                />
              )}
              {/* Auch am neuen Element: Wer eine Koordinate von der Polizei
                  bekommt, will die Markierung gleich dort anlegen und nicht
                  erst irgendwo setzen, speichern und dann verschieben. */}
              <FirecallItemFields
                item={item}
                setItemField={setItemField}
                autoFocusField={autoFocusField}
                disabledFields={multiple ? PER_VEHICLE_FIELDS : undefined}
              />
              {multiple && (
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={asPlatoon && !!brigade}
                      // The platoon is named after the brigade.
                      disabled={!brigade}
                      onChange={(e) => setAsPlatoon(e.target.checked)}
                    />
                  }
                  label={
                    brigade
                      ? t('einsatzmittel.quickAdd.asPlatoon', {
                          name: platoonName(brigade),
                        })
                      : t('einsatzmittel.quickAdd.asPlatoonNeedsFw')
                  }
                />
              )}
              {/* From the saved item: the dialog fills an empty `datum`. */}
              {isExistingItem && itemDefault && (
                <ItemTimestamps item={itemDefault} />
              )}
              {isExistingItem && (
                <Box
                  sx={{
                    display: 'flex',
                    gap: 0.5,
                    mt: 2,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Box
                    component="span"
                    sx={{
                      mr: 0.5,
                      fontSize: '0.875rem',
                      color: 'text.secondary',
                    }}
                  >
                    {t('firecallItem.order')}
                  </Box>
                  <Tooltip title={t('firecallItem.orderToBack')}>
                    <IconButton size="small" onClick={handleSendToBack}>
                      <VerticalAlignBottomIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={t('firecallItem.orderBackward')}>
                    <IconButton size="small" onClick={handleSendBackward}>
                      <ArrowDownwardIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={t('firecallItem.orderForward')}>
                    <IconButton size="small" onClick={handleBringForward}>
                      <ArrowUpwardIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={t('firecallItem.orderToFront')}>
                    <IconButton size="small" onClick={handleBringToFront}>
                      <VerticalAlignTopIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Box>
              )}
              {item.type === 'layer' && (
                <>
                  <DataSchemaEditor
                    dataSchema={item.get<DataSchemaField[]>('dataSchema') || []}
                    onChange={(schema: DataSchemaField[]) =>
                      setItemField('dataSchema', schema)
                    }
                    labelKeys={
                      '' + item.get('showLabels') === 'true'
                        ? resolveLabelFields(
                            item.get<string[]>('labelFields'),
                            item.get<DataSchemaField[]>('dataSchema'),
                          )
                        : []
                    }
                    onLabelKeysChange={onLabelKeysChange}
                  />
                  <HeatmapSettings
                    config={item.get<HeatmapConfig>('heatmapConfig')}
                    dataSchema={item.get<DataSchemaField[]>('dataSchema') || []}
                    onChange={onHeatmapChange}
                  />
                </>
              )}
              {item.type !== 'layer' && (
                <ItemDataFields
                  dataSchema={
                    item.layer ? layers[item.layer]?.dataSchema : undefined
                  }
                  fieldData={
                    item.get<Record<string, string | number | boolean>>(
                      'fieldData',
                    ) || {}
                  }
                  onChange={(fieldData) => setItemField('fieldData', fieldData)}
                  isNew={!item.id}
                  flushRef={dataFieldsRef}
                />
              )}
              {(item.type === 'vehicle' || item.type === 'tacticalUnit') && (
                <VehicleUnitSelect
                  itemId={item.id}
                  isUnit={item.type === 'tacticalUnit'}
                  value={item.get<string>('tacticalUnitId')}
                  onChange={(unitId) => setItemField('tacticalUnitId', unitId)}
                />
              )}
              {item.type === 'vehicle' && item.id && (
                <VehicleCrewSection vehicleId={item.id} />
              )}
            </>
          )}
        </DialogContent>
        {!isUpload && (
          <DialogActions>
            {item.id && (
              <Tooltip title={t('firecallItem.copy')}>
                <IconButton
                  onClick={async () => {
                    await copyAndSaveFirecallItems(
                      firecallId,
                      item.filteredData(),
                    );
                    setOpen(false);
                    onClose();
                  }}
                >
                  <ContentCopyIcon />
                </IconButton>
              </Tooltip>
            )}
            {item.id && (
              <Tooltip title={t('common.delete')}>
                <IconButton
                  onClick={() => setConfirmDelete(true)}
                  color="error"
                >
                  <DeleteIcon />
                </IconButton>
              </Tooltip>
            )}
            <Box sx={{ flex: 1 }} />
            {isNewVehicle && quickAddSelected.length > 0 && onCloseMultiple && (
              <Button
                color="primary"
                startIcon={<AddIcon />}
                variant="contained"
                onClick={handleQuickAddSubmit}
              >
                {t('firecallItem.addVehicles', { count: quickAddSelected.length })}
              </Button>
            )}
            {!(
              isNewVehicle &&
              quickAddSelected.length > 0 &&
              onCloseMultiple
            ) && (
              <Button
                color="primary"
                disabled={!canSave}
                startIcon={item.id ? <SaveIcon /> : <AddIcon />}
                variant="contained"
                onClick={handleSave}
              >
                {item.id
                  ? t('common.save')
                  : multiple
                    ? t('firecallItem.addVehicles', {
                        count: vehicleNames.length,
                      })
                    : t('common.add')}
              </Button>
            )}
          </DialogActions>
        )}
      </Dialog>
      {confirmDelete && (
        <ConfirmDialog
          title={t('firecallItem.deleteTitle', { name: item.title() })}
          text={t('firecallItem.deleteConfirm', { name: item.title() })}
          onConfirm={(result) => {
            setConfirmDelete(false);
            if (result) {
              setOpen(false);
              onClose({ ...item.filteredData(), deleted: true });
            }
          }}
        />
      )}
    </>
  );
}
