import Box from '@mui/material/Box';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import InputLabel from '@mui/material/InputLabel';
import ListSubheader from '@mui/material/ListSubheader';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import { StorageReference } from 'firebase/storage';
import { MuiColorInput } from 'mui-color-input';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import React, { useCallback, useMemo } from 'react';
import { parseTimestamp } from '../../common/time-format';
import { useFirecallId } from '../../hooks/useFirecall';
import { useFirecallLayers } from '../../hooks/useFirecallLayers';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  NON_DISPLAYABLE_ITEMS,
} from '../firebase/firestore';
import MyDateTimePicker from '../inputs/DateTimePicker';
import DownloadAllButton from '../inputs/DownloadAllButton';
import AttachmentGallery from '../inputs/AttachmentGallery';
import FileUploader from '../inputs/FileUploader';
import CoordinateFields from '../inputs/CoordinateFields';
import DiaryContactField from '../pages/DiaryContactField';
import { FirecallItemBase } from './elements/FirecallItemBase';
import FireBrigadeField from './FireBrigadeField';
import { icons } from './elements/icons';

export interface FirecallItemFieldsProps {
  item: FirecallItemBase;
  setItemField: (field: string, value: any) => void;
  showLatLng?: boolean;
  showLayerSelect?: boolean;
  autoFocus?: boolean;
  autoFocusField?: string;
  /** Text fields that cannot be filled right now; shown empty. */
  disabledFields?: readonly string[];
  /** Extra content directly below a field, by field name. */
  belowField?: Record<string, React.ReactNode>;
}

export default function FirecallItemFields({
  item,
  setItemField,
  showLatLng = true,
  showLayerSelect = true,
  autoFocus = false,
  autoFocusField,
  disabledFields = [],
  belowField,
}: FirecallItemFieldsProps) {
  const layers = useFirecallLayers();
  const firecallId = useFirecallId();
  const t = useTranslations();
  const translateLabel = useCallback(
    (key: string, fallback: string) => {
      const translationKey = `firecallItem.fields.${key}` as Parameters<typeof t>[0];
      return t.has(translationKey) ? t(translationKey) : fallback;
    },
    [t]
  );

  // Find the first text-like field that should receive autoFocus
  const firstTextFieldKey = useMemo(() => {
    if (autoFocusField) return autoFocusField;
    if (!autoFocus) return null;
    const fields = Object.entries(item.fields());
    const firstTextField = fields.find(([key]) => {
      const fieldType = item.fieldTypes()[key];
      // Text-like fields are those not in the special types list and not date fields
      return (
        !item.dateFields().includes(key) &&
        !['boolean', 'date', 'TaktischesZeichen', 'attachment', 'select', 'color', 'contact', 'brigade'].includes(fieldType)
      );
    });
    return firstTextField?.[0] ?? null;
  }, [autoFocus, autoFocusField, item]);

  // Ref callback to focus after MUI Dialog's focus trap settles
  const autoFocusRef = useCallback(
    (node: HTMLInputElement | null) => {
      if (node && firstTextFieldKey) {
        setTimeout(() => node.focus(), 100);
      }
    },
    [firstTextFieldKey]
  );

  const onChange =
    (field: string) => (event: React.ChangeEvent<HTMLInputElement>) => {
      setItemField(field, event.target.value);
    };

  // Zwei Aufrufe und kein gemeinsamer: `setItemField` setzt ein Feld, und
  // beide Aufrufer rechnen aus dem vorigen Stand weiter — die zweite Änderung
  // verliert die erste also nicht.
  const setPosition = useCallback(
    (lat: number, lng: number) => {
      setItemField('lat', lat);
      setItemField('lng', lng);
    },
    [setItemField]
  );

  const fileUploadComplete = useCallback(
    (key: string, refs: StorageReference[]) => {
      console.info(`file upload complete for ${key}: ${refs.toString()}`);
      const oldValue = (item as any)[key] || [];
      setItemField(key, [...oldValue, ...refs.map((r) => r.toString())]);
    },
    [item, setItemField]
  );

  return (
    <>
      {/* Die Position, in drei Schreibweisen und in jeder beschreibbar. Auch
          am **neuen** Element: Wer Koordinaten von der Polizei bekommt, will
          die Markierung gleich dort anlegen und nicht erst irgendwo setzen,
          speichern und dann verschieben. */}
      {showLatLng && NON_DISPLAYABLE_ITEMS.indexOf(item.type) < 0 && (
        <CoordinateFields
          lat={item.lat}
          lng={item.lng}
          onChange={setPosition}
        />
      )}

      {/* Dynamic fields from item.fields() */}
      {Object.entries(item.fields()).map(([key, rawLabel]) => {
        const label = translateLabel(key, rawLabel);
        return (
        <React.Fragment key={key}>
          {/* Date fields */}
          {item.dateFields().includes(key) && (
            <MyDateTimePicker
              label={label}
              value={
                (((item as any)[key] as string) &&
                  parseTimestamp((item as any)[key] as string)) ||
                null
              }
              setValue={(newValue) => {
                setItemField(key, newValue?.toISOString());
              }}
            />
          )}

          {/* Boolean fields */}
          {item.fieldTypes()[key] === 'boolean' && (
            <FormGroup>
              <FormControlLabel
                control={
                  <Switch
                    checked={
                      (item as any)[key] === 'true' ||
                      (item as any)[key] === true
                    }
                    onChange={(event, checked) => {
                      setItemField(key, checked ? 'true' : 'false');
                    }}
                  />
                }
                label={label}
              />
            </FormGroup>
          )}

          {/* Taktisches Zeichen selector */}
          {item.fieldTypes()[key] === 'TaktischesZeichen' && (
            <FormControl fullWidth sx={{ mt: 1 }}>
              <InputLabel htmlFor={`${key}-select`}>
                {t('firecallItem.tactical')}
              </InputLabel>
              <Select
                defaultValue=""
                id={`${key}-select`}
                label={t('firecallItem.tactical')}
                value={(item as any)[key] || ''}
                onChange={(event): void => {
                  setItemField(key, event.target.value as string);
                }}
              >
                <MenuItem value="">
                  <em>{t('firecallItem.tacticalNone')}</em>
                </MenuItem>
                {Object.entries(icons).map(([group, groupEntries]) => [
                  <ListSubheader key={group}>
                    {group.replace(/_/g, ' ')}
                  </ListSubheader>,
                  ...Object.entries(groupEntries).map(([name, icon]) => (
                    <MenuItem value={name} key={name}>
                      <Image
                        src={icon.url}
                        alt={name}
                        width={24}
                        height={24}
                        style={{ marginRight: 12, objectFit: 'contain' }}
                      />
                      {name.replace(/_/g, ' ')}
                    </MenuItem>
                  )),
                ])}
              </Select>
            </FormControl>
          )}

          {/* Select fields */}
          {item.fieldTypes()[key] === 'select' && (
            <FormControl fullWidth variant="standard">
              <InputLabel id={`firecall-item-${key}-label`}>
                {label}
              </InputLabel>
              <Select
                labelId={`firecall-item-${key}-label`}
                id={`firecall-item-${key}`}
                value={item.get<string>(key) || ''}
                label={label}
                onChange={(event): void => {
                  setItemField(key, event.target.value as string);
                }}
              >
                {Object.entries(item.selectValues()[key] || {}).map(
                  ([k, l]) => (
                    <MenuItem key={k} value={k}>
                      {l}
                    </MenuItem>
                  )
                )}
              </Select>
            </FormControl>
          )}

          {/* Attachment fields */}
          {item.fieldTypes()[key] === 'attachment' && (
            <>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  flexWrap: 'wrap',
                  mb: 1,
                }}
              >
                <FileUploader
                  onFileUploadComplete={(ref) => fileUploadComplete(key, ref)}
                  // Offline nur an einem bestehenden Element: Ein neues hat
                  // noch kein Dokument, in das der Upload später schreiben
                  // könnte.
                  offlineTarget={
                    item.id && firecallId && firecallId !== 'unknown'
                      ? {
                          docPath: `${FIRECALL_COLLECTION_ID}/${firecallId}/${FIRECALL_ITEMS_COLLECTION_ID}/${item.id}`,
                          field: key,
                        }
                      : undefined
                  }
                />
                {(item as any)[key] &&
                  ((item as any)[key] as string[]).length > 0 && (
                    <Box sx={{ ml: 'auto' }}>
                      <DownloadAllButton
                        urls={(item as any)[key] as string[]}
                      />
                    </Box>
                  )}
              </Box>
              {(item as any)[key] && (
                <AttachmentGallery
                  urls={(item as any)[key] as string[]}
                  edit
                  tileSize={96}
                  onDelete={(deletedUrl) => {
                    setItemField(
                      key,
                      ((item as any)[key] as string[]).filter(
                        (u) => u !== deletedUrl
                      )
                    );
                  }}
                />
              )}
            </>
          )}

          {/* Farbwähler. Ohne gewählte Farbe bleibt er leer und nennt die
              geltende Vorgabe nur als Platzhalter: Ein vorgetäuschter Wert
              (früher `#0000ff`) zeigt ein Fahrzeug blau, das rot gezeichnet
              wird, und ein `fallbackValue` schriebe ihn bei ungültiger Eingabe
              als gewählte Farbe ins Dokument (#836). */}
          {item.fieldTypes()[key] === 'color' && (
            <MuiColorInput
              value={(item as any)[key] || ''}
              placeholder={item.defaultColor()}
              // Sonst verdeckt das Label den Platzhalter, solange das Feld
              // nicht fokussiert ist.
              slotProps={{ inputLabel: { shrink: true } }}
              format="hex8"
              onChange={(newValue) => setItemField(key, newValue)}
              hideAlpha={false}
              fullWidth
              id={key}
              label={label}
              style={{ marginTop: 12 }}
            />
          )}

          {/* Sender and recipient of a diary entry, with suggestions */}
          {item.fieldTypes()[key] === 'contact' && (
            <DiaryContactField
              value={((item as any)[key] as string) || ''}
              onChange={(value) => setItemField(key, value)}
              textFieldProps={{ label, margin: 'dense', variant: 'standard' }}
            />
          )}

          {/* Fire brigade with the localities as suggestions */}
          {item.fieldTypes()[key] === 'brigade' && (
            <FireBrigadeField
              label={label}
              value={((item as any)[key] as string) || ''}
              onChange={(value) => setItemField(key, value)}
            />
          )}

          {/* Text/number/textarea fields (default) */}
          {!item.dateFields().includes(key) &&
            !['boolean', 'date', 'TaktischesZeichen', 'attachment', 'select', 'color', 'contact', 'brigade'].includes(
              item.fieldTypes()[key]
            ) && (
              <TextField
                margin="dense"
                id={key}
                label={label}
                type={item.fieldTypes()[key] || 'text'}
                multiline={item.fieldTypes()[key] === 'textarea'}
                fullWidth
                variant="standard"
                onChange={onChange(key)}
                disabled={disabledFields.includes(key)}
                value={
                  disabledFields.includes(key)
                    ? ''
                    : ((item as any)[key] as string) || ''
                }
                inputRef={key === firstTextFieldKey ? autoFocusRef : undefined}
              />
            )}
          {belowField?.[key]}
        </React.Fragment>
        );
      })}

      {/* Layer selector */}
      {showLayerSelect && NON_DISPLAYABLE_ITEMS.indexOf(item.type) < 0 && (
        <FormControl fullWidth variant="standard">
          <InputLabel id="firecall-item-layer-label">
            {t('firecall.fields.layer')}
          </InputLabel>
          <Select
            labelId="firecall-item-layer-label"
            id="firecall-item-layer"
            value={item.layer || ''}
            label={t('firecall.fields.layer')}
            onChange={(event): void => {
              setItemField('layer', event.target.value as string);
            }}
          >
            <MenuItem key="">{t('firecallItem.operationLayer')}</MenuItem>
            {Object.entries(layers)
              .filter(([key]) => key !== 'fallback')
              .map(([key, layer]) => (
                <MenuItem key={key} value={key}>
                  {layer.name}
                </MenuItem>
              ))}
          </Select>
        </FormControl>
      )}
    </>
  );
}
