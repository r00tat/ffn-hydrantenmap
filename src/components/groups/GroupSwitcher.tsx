'use client';

import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import type { SxProps, Theme } from '@mui/material/styles';
import { useTranslations } from 'next-intl';

export interface GroupOption {
  id: string;
  name: string;
  /**
   * Tiefe in der Gruppenhierarchie (`orderGroupsAsTree`); Untergruppen werden
   * in der Liste entsprechend eingerückt. Ohne Angabe 0.
   */
  depth?: number;
}

export interface GroupSwitcherProps {
  groups: readonly GroupOption[];
  /** Die gewählte Gruppe; `undefined`, solange es keine gibt. */
  value: string | undefined;
  /** Nur bei einem echten Wechsel, nicht bei erneuter Wahl derselben Gruppe. */
  onChange: (groupId: string) => void;
  /** Vorgabe: „Gruppe". */
  label?: string;
  disabled?: boolean;
  sx?: SxProps<Theme>;
}

/**
 * Die eine Gruppenauswahl der Gruppenseiten (Personal, Fahrtenbuch,
 * Bekleidung, Geräte, Atemschutz, Monitore …). Meist zusammen mit
 * `useFahrtenbuchGroup`, das Liste, Vorauswahl und Merken liefert.
 *
 * Immer sichtbar, auch bei nur einer Gruppe: So sieht man, in welcher Gruppe
 * man arbeitet. Gesperrt, solange es nichts umzuschalten gibt. Steht die
 * gewählte Gruppe nicht in der Liste — etwa ein Admin auf einer Gruppe ohne
 * Mitgliedschaft —, erscheint sie als eigener Eintrag mit ihrer ID, statt dass
 * MUI über einen Wert außerhalb der Auswahl warnt. Mit `depth` an den Gruppen
 * zeigt die Liste die Hierarchie eingerückt (Gruppenseite).
 */
export default function GroupSwitcher({
  groups,
  value,
  onChange,
  label,
  disabled,
  sx,
}: GroupSwitcherProps) {
  const t = useTranslations('groupSwitcher');
  const options =
    value && !groups.some((g) => g.id === value)
      ? [{ id: value, name: value }, ...groups]
      : groups;

  return (
    <TextField
      select
      size="small"
      label={label ?? t('label')}
      value={value ?? ''}
      onChange={(e) => {
        if (e.target.value !== value) onChange(e.target.value);
      }}
      disabled={disabled || options.length < 2}
      sx={[{ minWidth: 200 }, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      {options.map((g) => (
        <MenuItem key={g.id} value={g.id} sx={{ pl: 2 + (g.depth ?? 0) * 2 }}>
          {g.name}
        </MenuItem>
      ))}
    </TextField>
  );
}
