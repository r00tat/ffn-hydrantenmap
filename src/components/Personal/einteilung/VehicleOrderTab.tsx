'use client';

import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { saveDispatchOrders } from '../../../app/groups/einteilungRulesActions';
import {
  ALARM_LEVELS,
  newDispatchOrderId,
  type DispatchOrder,
} from '../../../common/crewProposal/dispatchOrder';
import { crewVehicleNames } from '../../../common/vehicle-utils';
import useEinteilungRules from '../../../hooks/useEinteilungRules';
import { useKostenersatzVehicles } from '../../../hooks/useKostenersatzVehicles';
import { useSnackbar } from '../../providers/SnackbarProvider';
import VehicleOrderEditor from './VehicleOrderEditor';

type Scope = 'any' | 'yes' | 'no';

function scopeOf(order: DispatchOrder): Scope {
  if (order.ueberoertlich === undefined) return 'any';
  return order.ueberoertlich ? 'yes' : 'no';
}

function withScope(order: DispatchOrder, scope: Scope): DispatchOrder {
  const { ueberoertlich: _drop, ...rest } = order;
  return scope === 'any' ? rest : { ...rest, ueberoertlich: scope === 'yes' };
}

function DispatchOrderCard({
  order,
  index,
  vehicleNames,
  onChange,
  onDelete,
}: {
  order: DispatchOrder;
  index: number;
  vehicleNames: readonly string[];
  onChange: (order: DispatchOrder) => void;
  onDelete: () => void;
}) {
  const t = useTranslations('einteilungRules');
  const toggleLevel = (level: string) =>
    onChange({
      ...order,
      levels: order.levels.includes(level)
        ? order.levels.filter((l) => l !== level)
        : ALARM_LEVELS.filter((l) => l === level || order.levels.includes(l)),
    });

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack spacing={2}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          <TextField
            size="small"
            label={t('dispatchName')}
            placeholder={t('dispatchUnnamed', { n: index + 1 })}
            value={order.name}
            onChange={(e) => onChange({ ...order, name: e.target.value })}
            sx={{ flex: 1 }}
          />
          <TextField
            select
            size="small"
            label={t('dispatchScope')}
            value={scopeOf(order)}
            onChange={(e) => onChange(withScope(order, e.target.value as Scope))}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="any">{t('dispatchScopeAny')}</MenuItem>
            <MenuItem value="yes">{t('dispatchScopeYes')}</MenuItem>
            <MenuItem value="no">{t('dispatchScopeNo')}</MenuItem>
          </TextField>
          <Tooltip title={t('dispatchDelete')}>
            <IconButton aria-label={t('dispatchDelete')} onClick={onDelete}>
              <DeleteIcon />
            </IconButton>
          </Tooltip>
        </Stack>
        <Stack spacing={0.5}>
          <Typography variant="body2" color="text.secondary">
            {t('dispatchLevels')}
          </Typography>
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
            {ALARM_LEVELS.map((level) => (
              <Chip
                key={level}
                label={level}
                size="small"
                color={order.levels.includes(level) ? 'primary' : 'default'}
                variant={order.levels.includes(level) ? 'filled' : 'outlined'}
                onClick={() => toggleLevel(level)}
                aria-pressed={order.levels.includes(level)}
              />
            ))}
          </Stack>
        </Stack>
        <Stack spacing={0.5}>
          <Typography variant="body2" color="text.secondary">
            {t('dispatchVehicles')}
          </Typography>
          <VehicleOrderEditor
            vehicleNames={vehicleNames}
            value={order.vehicles}
            onChange={(vehicles) => onChange({ ...order, vehicles })}
          />
        </Stack>
      </Stack>
    </Paper>
  );
}

/**
 * Reiter „Ausrückeordnung" auf `/ausrueckeordnung`: Regeln je Alarmstufe und
 * überörtlich, welche Fahrzeuge ausrücken und welches zuerst besetzt wird
 * (docs/einteilung-vorschlag.md). Gespeichert nur dieses Feld — die übrigen
 * Regeln bleiben unberührt.
 */
export default function VehicleOrderTab({ groupId }: { groupId: string }) {
  const t = useTranslations('einteilungRules');
  const showSnackbar = useSnackbar();
  const { rules, loaded } = useEinteilungRules(groupId);
  const { vehicles: catalogue } = useKostenersatzVehicles();
  const [draft, setDraft] = useState<DispatchOrder[]>();
  const [saving, setSaving] = useState(false);

  if (!loaded) {
    return <Typography color="text.secondary">{t('loading')}</Typography>;
  }

  const orders = draft ?? rules?.dispatchOrders ?? [];
  const vehicleNames = crewVehicleNames(
    catalogue,
    orders.flatMap((o) => o.vehicles),
  );

  const update = (index: number, order: DispatchOrder) =>
    setDraft(orders.map((o, i) => (i === index ? order : o)));
  const add = () =>
    setDraft([
      ...orders,
      {
        id: newDispatchOrderId(orders.map((o) => o.id)),
        name: '',
        levels: [],
        vehicles: [...vehicleNames],
      },
    ]);

  const save = async () => {
    setSaving(true);
    const result = await saveDispatchOrders({ groupId, dispatchOrders: orders });
    setSaving(false);
    if (result.success) {
      setDraft(undefined);
      showSnackbar(t('vehicleOrderSaved'), 'success');
    } else {
      showSnackbar(t('saveFailed'), 'error');
    }
  };

  return (
    <Stack spacing={2}>
      <Typography color="text.secondary">{t('vehicleOrderIntro')}</Typography>
      {orders.length === 0 && (
        <Typography color="text.secondary">{t('dispatchNone')}</Typography>
      )}
      {orders.map((order, index) => (
        <DispatchOrderCard
          key={order.id}
          order={order}
          index={index}
          vehicleNames={vehicleNames}
          onChange={(o) => update(index, o)}
          onDelete={() => setDraft(orders.filter((_, i) => i !== index))}
        />
      ))}
      <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between' }}>
        <Button startIcon={<AddIcon />} onClick={add}>
          {t('dispatchAdd')}
        </Button>
        <Stack direction="row" spacing={2}>
          {draft !== undefined && (
            <Button onClick={() => setDraft(undefined)} disabled={saving}>
              {t('discard')}
            </Button>
          )}
          <Button variant="contained" onClick={save} disabled={draft === undefined || saving}>
            {t('vehicleOrderSave')}
          </Button>
        </Stack>
      </Stack>
    </Stack>
  );
}
