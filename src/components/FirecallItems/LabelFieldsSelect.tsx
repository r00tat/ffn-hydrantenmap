'use client';

import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormHelperText from '@mui/material/FormHelperText';
import InputLabel from '@mui/material/InputLabel';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import { useTranslations } from 'next-intl';
import { LABEL_NAME_KEY, resolveLabelFields } from '../../common/labelFields';
import { DataSchemaField } from '../firebase/firestore';

export interface LabelFieldsSelectProps {
  value: string[] | undefined;
  dataSchema: DataSchemaField[];
  /** False while the layer hides its labels. */
  labelsShown: boolean;
  onChange: (value: string[]) => void;
}

/** Selects what the map labels of a layer's items contain. */
export default function LabelFieldsSelect({
  value,
  dataSchema,
  labelsShown,
  onChange,
}: LabelFieldsSelectProps) {
  const t = useTranslations('firecallItem');
  if (dataSchema.length === 0) return null;

  const options = [
    { key: LABEL_NAME_KEY, label: t('fields.name') },
    ...dataSchema.map((f) => ({
      key: f.key,
      label: f.unit ? `${f.label} (${f.unit})` : f.label,
    })),
  ];
  const selected = resolveLabelFields(value, dataSchema);

  return (
    <FormControl
      fullWidth
      variant="standard"
      disabled={!labelsShown}
      sx={{ mt: 1 }}
    >
      <InputLabel id="layer-label-fields-label">{t('labelFields')}</InputLabel>
      <Select
        multiple
        labelId="layer-label-fields-label"
        id="layer-label-fields"
        value={selected}
        onChange={(event) => {
          const next = event.target.value as string[];
          // Keep the order of the data fields, not the order of the clicks.
          onChange(options.map((o) => o.key).filter((k) => next.includes(k)));
        }}
        renderValue={(keys) =>
          options
            .filter((o) => keys.includes(o.key))
            .map((o) => o.label)
            .join(', ')
        }
      >
        {options.map((o) => (
          <MenuItem key={o.key} value={o.key} dense>
            <Checkbox size="small" checked={selected.includes(o.key)} />
            <ListItemText primary={o.label} />
          </MenuItem>
        ))}
      </Select>
      <FormHelperText>
        {labelsShown ? t('labelFieldsHint') : t('labelFieldsOff')}
      </FormHelperText>
    </FormControl>
  );
}
