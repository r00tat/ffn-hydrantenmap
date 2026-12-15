'use client';

import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import type { DispatchContext, DispatchOrder } from '../../common/crewProposal/dispatchOrder';

/** Worauf „überörtlich" beruht; `manual`, wenn von Hand umgeschaltet. */
export type DispatchBasis = NonNullable<DispatchContext['basis']> | 'manual';

/** Auswahl „keine Ausrückeordnung" im Select. */
export const NO_DISPATCH_ORDER = '__none__';

/**
 * Ausrückeordnung in der Fahrzeugeinteilung (docs/einteilung-vorschlag.md):
 * die aus Alarmstufe und „überörtlich" gewählte Regel, umschaltbar, und die
 * Fahrzeuge der Regel, die noch nicht aktiv sind, mit einem Druck aktivieren.
 */
export default function DispatchOrderBar({
  orders,
  level,
  selectedId,
  onSelect,
  ueberoertlich,
  onUeberoertlich,
  basis,
  missing,
  onActivate,
  readOnly,
}: {
  orders: readonly DispatchOrder[];
  level: string | null;
  /** Gewählte Regel; `NO_DISPATCH_ORDER` für keine. */
  selectedId: string;
  onSelect: (id: string) => void;
  ueberoertlich: boolean;
  onUeberoertlich: (value: boolean) => void;
  basis?: DispatchBasis;
  /** Fahrzeuge der Regel, die im Einsatz noch fehlen. */
  missing: readonly string[];
  onActivate: () => void;
  readOnly: boolean;
}) {
  const t = useTranslations('crewDispatch');
  return (
    <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 2, rowGap: 1 }}>
      <TextField
        select
        size="small"
        label={t('dispatchOrder')}
        value={selectedId}
        onChange={(e) => onSelect(e.target.value)}
        sx={{ minWidth: 220 }}
      >
        {orders.map((order, index) => (
          <MenuItem key={order.id} value={order.id}>
            {order.name || t('dispatchUnnamed', { n: index + 1 })}
          </MenuItem>
        ))}
        <MenuItem value={NO_DISPATCH_ORDER}>{t('dispatchOrderNone')}</MenuItem>
      </TextField>
      <Typography color="text.secondary">
        {level ? t('dispatchLevel', { level }) : t('dispatchLevelUnknown')}
      </Typography>
      <FormControlLabel
        control={
          <Switch checked={ueberoertlich} onChange={(e) => onUeberoertlich(e.target.checked)} />
        }
        label={t('dispatchUeberoertlich')}
      />
      {basis && (
        <Typography variant="body2" color="text.secondary">
          {t(`dispatchBasis.${basis}`)}
        </Typography>
      )}
      {!readOnly && missing.length > 0 && (
        <Tooltip title={missing.join(', ')} describeChild>
          <Button variant="outlined" startIcon={<LocalShippingIcon />} onClick={onActivate}>
            {t('dispatchActivate', { count: missing.length })}
          </Button>
        </Tooltip>
      )}
    </Stack>
  );
}
