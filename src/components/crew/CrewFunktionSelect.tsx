'use client';

import Box from '@mui/material/Box';
import FormControl from '@mui/material/FormControl';
import MenuItem from '@mui/material/MenuItem';
import Select, { SelectChangeEvent, SelectProps } from '@mui/material/Select';
import type { SxProps, Theme } from '@mui/material/styles';
import useCrewFunktionen from '../../hooks/useCrewFunktionen';
import CrewFunktionChip from './CrewFunktionChip';

/**
 * Auswahl der Funktion einer Person: die Funktionen der Gruppe in ihrer
 * Reihenfolge, als farbiges Kürzel samt Namen. Ausgeblendete fehlen, außer
 * die Person trägt sie schon.
 */
export default function CrewFunktionSelect({
  value,
  onChange,
  readOnly,
  variant,
  showName = true,
  formSx,
  'data-testid': testId,
}: {
  value: string;
  onChange: (funktion: string) => void;
  readOnly?: boolean;
  variant?: SelectProps['variant'];
  /** In der Anzeige auch den vollen Namen zeigen; im Menü steht er immer. */
  showName?: boolean;
  formSx?: SxProps<Theme>;
  'data-testid'?: string;
}) {
  const { options, get } = useCrewFunktionen();
  return (
    <FormControl size="small" sx={formSx}>
      <Select
        value={value}
        onChange={(e: SelectChangeEvent) => onChange(e.target.value)}
        size="small"
        variant={variant}
        readOnly={readOnly}
        data-testid={testId}
        renderValue={(id) => (
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
            <CrewFunktionChip funktion={id} sx={{ minWidth: 44 }} />
            {showName && get(id).name}
          </Box>
        )}
        sx={{ '& .MuiSelect-select': { py: 0.25 } }}
      >
        {options(value).map((f) => (
          <MenuItem key={f.id} value={f.id} sx={{ gap: 1 }}>
            {/* Das Kürzel ist Schmuck; vorgelesen wird der Name. */}
            <CrewFunktionChip funktion={f.id} aria-hidden sx={{ minWidth: 44 }} />
            {f.name}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
