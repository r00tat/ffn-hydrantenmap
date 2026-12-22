'use client';

import DeleteIcon from '@mui/icons-material/Delete';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  deviceResult,
  POINT_RESULTS,
  setOpenPointsOk,
  type DeviceDraft,
  type PointResult,
} from '../../common/atemschutzInspection';
import ImagePicker from '../Fahrtenbuch/ImagePicker';

export interface InspectionDeviceCardProps {
  device: DeviceDraft;
  urls: Record<string, string>;
  pending?: File[];
  disabled?: boolean;
  /** The defect of this device is already reported (editing). */
  defectReported?: boolean;
  onChange: (device: DeviceDraft) => void;
  onPendingChange: (files: File[]) => void;
  onRemove: () => void;
}

const RESULT_COLOR = { ok: 'success', defect: 'error', na: 'standard' } as const;

/** Keeps the typed text ("12,") that a plain number would swallow. */
function ValueField({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value?: number;
  disabled?: boolean;
  onChange: (value?: number) => void;
}) {
  const [text, setText] = useState(value == null ? '' : String(value).replace('.', ','));
  const parse = (raw: string) => {
    const trimmed = raw.trim();
    return trimmed ? Number(trimmed.replace(',', '.')) : undefined;
  };
  const invalid = Number.isNaN(parse(text));
  return (
    <TextField
      size="small"
      label={label}
      value={text}
      error={invalid}
      disabled={disabled}
      onChange={(e) => {
        setText(e.target.value);
        const next = parse(e.target.value);
        onChange(Number.isNaN(next) ? undefined : next);
      }}
      slotProps={{ htmlInput: { inputMode: 'decimal' } }}
      sx={{ width: 110 }}
    />
  );
}

export default function InspectionDeviceCard({
  device,
  urls,
  pending = [],
  disabled,
  defectReported,
  onChange,
  onPendingChange,
  onRemove,
}: InspectionDeviceCardProps) {
  const t = useTranslations('atemschutz');
  const result = deviceResult(device);

  const patchPoint = (id: string, patch: { result?: PointResult; value?: number }) =>
    onChange({
      ...device,
      points: device.points.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });

  return (
    <Card variant="outlined" role="group" aria-label={device.label}>
      <CardContent>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="subtitle1">{device.label}</Typography>
            <Typography variant="caption" color="text.secondary">
              {t(`typ.${device.typ}`)}
            </Typography>
          </Box>
          <Chip
            size="small"
            color={result === 'ok' ? 'success' : result === 'defect' ? 'error' : 'default'}
            label={result === 'open' ? t('pruefung.open') : t(`pruefung.result.${result}`)}
          />
          <Button
            size="small"
            startIcon={<DoneAllIcon />}
            disabled={disabled || device.points.every((p) => p.result)}
            onClick={() => onChange(setOpenPointsOk(device))}
          >
            {t('pruefung.allOk')}
          </Button>
          <IconButton
            aria-label={t('pruefung.removeDevice', { name: device.label })}
            disabled={disabled}
            onClick={onRemove}
          >
            <DeleteIcon />
          </IconButton>
        </Stack>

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
              {point.unit && (
                <ValueField
                  label={point.unit}
                  value={point.value}
                  disabled={disabled}
                  onChange={(value) => patchPoint(point.id, { value })}
                />
              )}
              <ToggleButtonGroup
                exclusive
                size="small"
                aria-label={point.label}
                disabled={disabled}
                value={point.result ?? null}
                onChange={(_, next: PointResult | null) =>
                  patchPoint(point.id, { result: next ?? undefined })
                }
              >
                {POINT_RESULTS.map((value) => (
                  <ToggleButton key={value} value={value} color={RESULT_COLOR[value]}>
                    {t(`pruefung.result.${value}`)}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Stack>
          ))}
        </Stack>

        {result === 'defect' && !defectReported && (
          <Typography variant="caption" color="error">
            {t('pruefung.defectHint')}
          </Typography>
        )}
        <TextField
          fullWidth
          multiline
          size="small"
          label={t('pruefung.remark')}
          value={device.remark ?? ''}
          disabled={disabled}
          onChange={(e) => onChange({ ...device, remark: e.target.value })}
          sx={{ my: 2 }}
        />
        <ImagePicker
          images={device.images ?? []}
          urls={urls}
          pending={pending}
          disabled={disabled}
          onAdd={(files) => onPendingChange([...pending, ...files])}
          onRemovePending={(index) => onPendingChange(pending.filter((_, i) => i !== index))}
          onRemove={(path) =>
            onChange({ ...device, images: device.images?.filter((p) => p !== path) })
          }
        />
      </CardContent>
    </Card>
  );
}
