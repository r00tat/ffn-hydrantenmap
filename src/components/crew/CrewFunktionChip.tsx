'use client';

import Chip, { ChipProps } from '@mui/material/Chip';
import { crewFunktionChipSx } from '../../common/crewFunktionen';
import useCrewFunktionen from '../../hooks/useCrewFunktionen';

/**
 * Kürzel einer Funktion (GK, MA, ATS …) in den Farben der Gruppe — überall,
 * wo die Besatzung steht, dasselbe Kennzeichen. Der volle Name steht im Titel.
 */
export default function CrewFunktionChip({
  funktion,
  size = 'small',
  sx,
  ...props
}: { funktion: string | undefined } & Omit<ChipProps, 'label'>) {
  const def = useCrewFunktionen().get(funktion);
  return (
    <Chip
      size={size}
      label={def.shortForm}
      title={def.name}
      sx={[
        { borderRadius: 1, ...crewFunktionChipSx(def) },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      {...props}
    />
  );
}
