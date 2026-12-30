'use client';

import Autocomplete from '@mui/material/Autocomplete';
import TextField, { TextFieldProps } from '@mui/material/TextField';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import useFirecall from '../../hooks/useFirecall';
import { useFirecallItems } from '../firebase/firestoreHooks';
import { collectDiaryContacts } from './diaryContacts';

/** Suggestions for the sender and recipient of a diary entry. */
export function useDiaryContacts(): string[] {
  const t = useTranslations('tagebuch.contacts');
  const items = useFirecallItems();
  const fw = useFirecall()?.fw;
  return useMemo(
    () => 
      collectDiaryContacts(
        items,
        [t('commander'), t('incidentCommand'), t('controlCentre')],
        fw,
      ),
    [fw, items, t],
  );
}

/** Free text; a tap opens the list, a second one fills the field. */
export function DiaryContactInput({
  value,
  onChange,
  options,
  sx,
  textFieldProps,
}: {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  sx?: React.ComponentProps<typeof Autocomplete>['sx'];
  textFieldProps?: Omit<TextFieldProps, 'slotProps' | 'value' | 'onChange'>;
}) {
  return (
    <Autocomplete
      freeSolo
      openOnFocus
      options={options}
      inputValue={value}
      onInputChange={(_, next) => onChange(next)}
      sx={sx}
      renderInput={(params) => <TextField {...params} {...textFieldProps} />}
    />
  );
}

/** For the entry dialog, which has no list of its own. */
export default function DiaryContactField(
  props: Omit<React.ComponentProps<typeof DiaryContactInput>, 'options'>,
) {
  return <DiaryContactInput {...props} options={useDiaryContacts()} />;
}
