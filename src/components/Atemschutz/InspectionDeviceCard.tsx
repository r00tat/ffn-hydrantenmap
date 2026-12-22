'use client';

import DeleteIcon from '@mui/icons-material/Delete';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  deviceInspectors,
  deviceResult,
  formatValue,
  isRated,
  POINT_RESULTS,
  type InspectedDevice,
  type Inspection,
  type InspectionChange,
  type PointResult,
} from '../../common/atemschutzInspection';
import ImagePicker from '../Fahrtenbuch/ImagePicker';
import AutosaveField from './AutosaveField';

export interface InspectionDeviceCardProps {
  inspection: Inspection;
  device: InspectedDevice;
  urls: Record<string, string>;
  /** Photos that are being uploaded. */
  uploading?: File[];
  /** Closed inspection: nothing can be changed. */
  readOnly?: boolean;
  /** Offline: the fields stay visible but take no input. */
  disabled?: boolean;
  canRemove?: boolean;
  /** Name that is recorded with a rating. */
  inspectorName: string;
  onChange: (change: InspectionChange) => void;
  onAddImages: (files: File[]) => void;
}

const RESULT_COLOR = { ok: 'success', defect: 'error', na: 'standard' } as const;

/** `null` for an empty field, `undefined` for something that is no number. */
function parseValue(raw: string): number | null | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) ? value : undefined;
}

export default function InspectionDeviceCard({
  inspection,
  device,
  urls,
  uploading,
  readOnly,
  disabled,
  canRemove,
  inspectorName,
  onChange,
  onAddImages,
}: InspectionDeviceCardProps) {
  const t = useTranslations('atemschutz');
  const { geraetId } = device;
  const result = deviceResult(device);
  const rated = isRated(device);
  // Finished devices start closed. Decided once: a card that closes under the
  // finger with the last rating would take the remark field away.
  const [expanded, setExpanded] = useState(() => !rated && !readOnly);
  const inspectors = deviceInspectors(inspection, device);

  return (
    <Accordion
      variant="outlined"
      disableGutters
      expanded={expanded}
      onChange={(_, next) => setExpanded(next)}
      role="group"
      aria-label={device.label}
      slotProps={{ transition: { unmountOnExit: true } }}
    >
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', width: '100%', pr: 1 }}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography>{device.label}</Typography>
            <Typography variant="caption" color="text.secondary">
              {[t(`typ.${device.typ}`), inspectors.join(', ')].filter(Boolean).join(' · ')}
            </Typography>
          </Box>
          {!rated && result === 'defect' && (
            <Chip size="small" label={t('pruefung.open')} />
          )}
          <Chip
            size="small"
            color={result === 'ok' ? 'success' : result === 'defect' ? 'error' : 'default'}
            label={result === 'open' ? t('pruefung.open') : t(`pruefung.result.${result}`)}
          />
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={1}>
          {device.points.map((point) => (
            <Stack
              key={point.id}
              direction="row"
              spacing={1}
              useFlexGap
              sx={{ alignItems: 'center', flexWrap: 'wrap' }}
            >
              <Typography variant="body2" sx={{ flexGrow: 1, minWidth: 140 }}>
                {point.label}
              </Typography>
              {readOnly ? (
                <Typography
                  variant="body2"
                  color={point.result === 'defect' ? 'error' : 'text.secondary'}
                >
                  {[
                    point.value != null ? formatValue(point.value, point.unit) : '',
                    point.result ? t(`pruefung.result.${point.result}`) : t('pruefung.open'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography>
              ) : (
                <>
                  {point.unit && (
                    <AutosaveField
                      size="small"
                      label={point.unit}
                      value={point.value == null ? '' : formatValue(point.value)}
                      disabled={disabled}
                      isValid={(text) => parseValue(text) !== undefined}
                      onSave={(text) =>
                        onChange({
                          kind: 'value',
                          geraetId,
                          pointId: point.id,
                          value: parseValue(text) ?? null,
                          inspectorName,
                        })
                      }
                      slotProps={{ htmlInput: { inputMode: 'decimal' } }}
                      sx={{ width: 110 }}
                    />
                  )}
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    aria-label={point.label}
                    disabled={disabled}
                    value={point.result ?? null}
                    onChange={(_, next: PointResult | null) =>
                      onChange({
                        kind: 'rate',
                        geraetId,
                        pointId: point.id,
                        result: next,
                        inspectorName,
                      })
                    }
                  >
                    {POINT_RESULTS.map((value) => (
                      <ToggleButton key={value} value={value} color={RESULT_COLOR[value]}>
                        {t(`pruefung.result.${value}`)}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                </>
              )}
            </Stack>
          ))}

          {!readOnly && (
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              <Button
                size="small"
                startIcon={<DoneAllIcon />}
                disabled={disabled || rated}
                onClick={() => onChange({ kind: 'rateOpenOk', geraetId, inspectorName })}
              >
                {t('pruefung.allOk')}
              </Button>
              {canRemove && (
                <Button
                  size="small"
                  color="error"
                  startIcon={<DeleteIcon />}
                  disabled={disabled}
                  onClick={() => onChange({ kind: 'removeDevice', geraetId })}
                >
                  {t('pruefung.removeDevice')}
                </Button>
              )}
            </Stack>
          )}
          {result === 'defect' && !device.mangelId && !readOnly && (
            <Typography variant="caption" color="error">
              {t('pruefung.defectHint')}
            </Typography>
          )}
          {readOnly ? (
            device.remark && <Typography variant="body2">{device.remark}</Typography>
          ) : (
            <Box sx={{ py: 1 }}>
              <AutosaveField
                fullWidth
                multiline
                size="small"
                label={t('pruefung.remark')}
                value={device.remark ?? ''}
                disabled={disabled}
                onSave={(remark) => onChange({ kind: 'remark', geraetId, remark })}
              />
            </Box>
          )}
          {(!readOnly || !!device.images?.length) && (
            <ImagePicker
              images={device.images ?? []}
              urls={urls}
              pending={uploading}
              loading={!!uploading?.length}
              readOnly={readOnly}
              disabled={disabled || !!uploading?.length}
              onAdd={onAddImages}
              onRemove={(path) => onChange({ kind: 'removeImage', geraetId, path })}
            />
          )}
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
