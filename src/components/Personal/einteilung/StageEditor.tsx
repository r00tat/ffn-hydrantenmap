'use client';

import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DeleteIcon from '@mui/icons-material/Delete';
import Autocomplete from '@mui/material/Autocomplete';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import type { CrewFunktionDef } from '../../../common/crewFunktionen';
import type { DispatchOrder } from '../../../common/crewProposal/dispatchOrder';
import { isRequirement, type EinteilungStage } from '../../../common/crewProposal/einteilungRules';
import type { CatalogQualification } from '../../../common/crewProposal/qualificationCatalog';
import RankListEditor from './RankListEditor';

/**
 * Eine Stufe: Funktion, wer sie übernehmen kann, einmal je Einsatz, ersetzt,
 * und bei welchen Ausrückeordnungen sie gilt.
 */
export default function StageEditor({
  stage,
  index,
  total,
  funktionen,
  usedFunktionen,
  vehicleNames,
  dispatchOrders = [],
  catalog,
  shortForms,
  onChange,
  onMove,
  onRemove,
}: {
  stage: EinteilungStage;
  index: number;
  total: number;
  funktionen: readonly CrewFunktionDef[];
  usedFunktionen: readonly string[];
  vehicleNames: readonly string[];
  dispatchOrders?: readonly DispatchOrder[];
  catalog: readonly CatalogQualification[];
  shortForms: readonly string[];
  onChange: (stage: EinteilungStage) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('einteilungRules');
  const selectable = funktionen.filter(
    (f) => f.id === stage.funktion || !usedFunktionen.includes(f.id),
  );
  const requirement = isRequirement(stage.funktion);

  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid={`stage-${index}`}>
      <Stack spacing={2}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Typography variant="h6" sx={{ minWidth: 32 }}>
            {index + 1}.
          </Typography>
          {requirement ? (
            // Anforderung: nur ein Name, die Person bleibt FM.
            <TextField
              size="small"
              label={t('requirementName')}
              helperText={t('requirementHint')}
              value={stage.requirement ?? ''}
              onChange={(event) => onChange({ ...stage, requirement: event.target.value })}
              slotProps={{ htmlInput: { maxLength: 24 } }}
              sx={{ minWidth: 220, flex: 1 }}
            />
          ) : (
            <TextField
              select
              size="small"
              label={t('funktion')}
              value={stage.funktion}
              onChange={(event) => onChange({ ...stage, funktion: event.target.value })}
              sx={{ minWidth: 220, flex: 1 }}
            >
              {selectable.map((f) => (
                <MenuItem key={f.id} value={f.id}>
                  {f.name} ({f.shortForm})
                </MenuItem>
              ))}
            </TextField>
          )}
          <IconButton aria-label={t('moveUp')} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUpwardIcon />
          </IconButton>
          <IconButton
            aria-label={t('moveDown')}
            disabled={index === total - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDownwardIcon />
          </IconButton>
          <IconButton aria-label={t('removeStage')} onClick={onRemove}>
            <DeleteIcon />
          </IconButton>
        </Stack>

        <RankListEditor
          label={t('whoCan')}
          value={stage.qualifications}
          onChange={(qualifications) => onChange({ ...stage, qualifications })}
          catalog={catalog}
          options={shortForms}
        />

        {!requirement && (
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={2}
            sx={{ alignItems: { md: 'center' } }}
          >
            <FormControlLabel
              control={
                <Checkbox
                  checked={!!stage.oncePerFirecall}
                  onChange={(event) =>
                    onChange({
                      ...stage,
                      oncePerFirecall: event.target.checked || undefined,
                      vehiclePreference: event.target.checked ? stage.vehiclePreference : undefined,
                    })
                  }
                />
              }
              label={t('oncePerFirecall')}
            />
            {stage.oncePerFirecall && (
              <Autocomplete
                multiple
                size="small"
                options={[...vehicleNames]}
                value={stage.vehiclePreference ?? []}
                onChange={(_, vehiclePreference) => onChange({ ...stage, vehiclePreference })}
                sx={{ minWidth: 260, flex: 1 }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label={t('vehiclePreference')}
                    helperText={t('vehiclePreferenceHint')}
                  />
                )}
              />
            )}
            <Autocomplete
              multiple
              size="small"
              options={funktionen.filter((f) => f.id !== stage.funktion).map((f) => f.id)}
              getOptionLabel={(id) => funktionen.find((f) => f.id === id)?.name ?? id}
              value={stage.replaces ?? []}
              onChange={(_, replaces) =>
                onChange({ ...stage, replaces: replaces.length ? replaces : undefined })
              }
              sx={{ minWidth: 260, flex: 1 }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={t('replaces')}
                  placeholder={stage.replaces?.length ? undefined : t('replacesNone')}
                  helperText={t('replacesHint')}
                />
              )}
            />
          </Stack>
        )}

        {dispatchOrders.length > 0 && (
          <Autocomplete
            multiple
            size="small"
            options={dispatchOrders.map((o) => o.id)}
            getOptionLabel={(id) => dispatchOrders.find((o) => o.id === id)?.name || id}
            // Nur vorhandene Ordnungen zeigen; IDs gelöschter zählen ohnehin nicht.
            value={(stage.dispatchOrderIds ?? []).filter((id) =>
              dispatchOrders.some((o) => o.id === id),
            )}
            onChange={(_, ids) =>
              onChange({ ...stage, dispatchOrderIds: ids.length ? ids : undefined })
            }
            renderInput={(params) => (
              <TextField
                {...params}
                label={t('dispatchOrders')}
                placeholder={stage.dispatchOrderIds?.length ? undefined : t('dispatchOrdersAll')}
                helperText={t('dispatchOrdersHint')}
              />
            )}
          />
        )}
      </Stack>
    </Paper>
  );
}
