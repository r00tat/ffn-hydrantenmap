'use client';

import Autocomplete, { createFilterOptions } from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';
import { useMemo } from 'react';
import { BURGENLAND_LOCALITIES } from '../../common/burgenlandLocalities';
import useFirecall from '../../hooks/useFirecall';
import { useFirecallItems } from '../firebase/firestoreHooks';
import { collectFwOptions } from '../pages/quick-add-utils';
import { DEFAULT_EINSATZ_FW } from './einsatzDefaults';

// Own brigade and those in the firecall come first; the rest is found by typing.
const filterOptions = createFilterOptions<string>({ limit: 30 });

/** Brigade of a vehicle or unit: free text with the localities as suggestions. */
export default function FireBrigadeField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const items = useFirecallItems();
  const ownFw = useFirecall()?.fw || DEFAULT_EINSATZ_FW;
  const options = useMemo(
    () => collectFwOptions(items, ownFw, BURGENLAND_LOCALITIES),
    [items, ownFw],
  );
  return (
    <Autocomplete
      freeSolo
      options={options}
      filterOptions={filterOptions}
      inputValue={value}
      onInputChange={(_, next) => onChange(next)}
      renderInput={(params) => (
        <TextField {...params} label={label} margin="dense" variant="standard" />
      )}
    />
  );
}
