'use client';

import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import type { CrewFunktionDef } from '../../../common/crewFunktionen';
import {
  MAX_POSITION_COUNT,
  MAX_SEATS,
  type VehiclePosition,
  type VehicleRules,
} from '../../../common/crewProposal/einteilungRules';
import type { CatalogQualification } from '../../../common/crewProposal/qualificationCatalog';
import RankListEditor from './RankListEditor';

function numberOrUndefined(raw: string): number | undefined {
  return raw === '' ? undefined : Number(raw);
}

/** Kurzbeschreibung im zugeklappten Zustand, z. B. „9 Sitzplätze · GK, MA". */
function summary(
  rules: VehicleRules | undefined,
  nameOf: (id: string) => string,
  seatsLabel: (seats: number) => string,
): string {
  if (!rules) return '';
  const parts: string[] = [];
  if (rules.seats) parts.push(seatsLabel(rules.seats));
  if (rules.positions.length) {
    parts.push(
      rules.positions
        .map((p) => `${(p.count ?? 1) > 1 ? `${p.count}× ` : ''}${nameOf(p.funktion)}`)
        .join(', '),
    );
  }
  return parts.join(' · ');
}

/**
 * Regeln eines Fahrzeugs: Sitzplätze, Positionen (Funktion, Anzahl, optional
 * eigene Rangliste) und eine Rangliste für die übrigen Sitzplätze.
 */
export default function VehicleRulesEditor({
  vehicleName,
  value,
  funktionen,
  stageFunktionIds,
  catalog,
  shortForms,
  onChange,
}: {
  vehicleName: string;
  value: VehicleRules | undefined;
  /** Alle wählbaren Funktionen; eine, die noch keine Stufe ist, legt die
   *  Verwaltung beim Speichern der Position oben als Stufe an. */
  funktionen: readonly CrewFunktionDef[];
  /** Funktionen, die schon Stufe sind — die erste davon ist die Vorgabe einer neuen Position. */
  stageFunktionIds: readonly string[];
  catalog: readonly CatalogQualification[];
  shortForms: readonly string[];
  onChange: (value: VehicleRules) => void;
}) {
  const t = useTranslations('einteilungRules');
  const rules: VehicleRules = value ?? { vehicleName, positions: [] };
  const nameOf = (id: string) => funktionen.find((f) => f.id === id)?.shortForm ?? id;
  const setPosition = (index: number, position: VehiclePosition) =>
    onChange({ ...rules, positions: rules.positions.map((p, i) => (i === index ? position : p)) });

  return (
    <Accordion disableGutters variant="outlined">
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Typography sx={{ fontWeight: 500, mr: 2 }}>{vehicleName}</Typography>
        <Typography color="text.secondary">
          {summary(value, nameOf, (seats) => t('seatsSummary', { seats }))}
        </Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          <TextField
            size="small"
            type="number"
            label={t('seats')}
            helperText={t('seatsHint')}
            value={rules.seats ?? ''}
            onChange={(event) => onChange({ ...rules, seats: numberOrUndefined(event.target.value) })}
            slotProps={{ htmlInput: { min: 1, max: MAX_SEATS } }}
            sx={{ maxWidth: 260 }}
          />
          <TextField
            size="small"
            type="number"
            label={t('minCrew')}
            helperText={t('minCrewHint')}
            value={rules.minCrew ?? ''}
            onChange={(event) =>
              onChange({ ...rules, minCrew: numberOrUndefined(event.target.value) })
            }
            slotProps={{ htmlInput: { min: 1, max: MAX_SEATS } }}
            sx={{ maxWidth: 420 }}
          />

          <Typography variant="subtitle2">{t('positions')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('positionsAddStage')}
          </Typography>
          {rules.positions.map((position, index) => (
            <Paper key={index} variant="outlined" sx={{ p: 1.5 }}>
              <Stack spacing={1}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
                  <TextField
                    select
                    size="small"
                    label={t('funktion')}
                    value={position.funktion}
                    onChange={(event) => setPosition(index, { ...position, funktion: event.target.value })}
                    sx={{ minWidth: 200 }}
                  >
                    {funktionen.map((f) => (
                      <MenuItem key={f.id} value={f.id}>
                        {f.name === f.shortForm ? f.name : `${f.name} (${f.shortForm})`}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    size="small"
                    type="number"
                    label={t('count')}
                    value={position.count ?? 1}
                    onChange={(event) =>
                      setPosition(index, { ...position, count: numberOrUndefined(event.target.value) })
                    }
                    slotProps={{ htmlInput: { min: 1, max: MAX_POSITION_COUNT } }}
                    sx={{ width: 90 }}
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        checked={!!position.qualifications}
                        onChange={(event) =>
                          setPosition(index, {
                            ...position,
                            qualifications: event.target.checked ? [] : undefined,
                          })
                        }
                      />
                    }
                    label={t('ownRankList')}
                  />
                  <IconButton
                    aria-label={t('removePosition')}
                    onClick={() =>
                      onChange({ ...rules, positions: rules.positions.filter((_, i) => i !== index) })
                    }
                  >
                    <DeleteIcon />
                  </IconButton>
                </Stack>
                {position.qualifications && (
                  <RankListEditor
                    label={t('whoCanHere')}
                    value={position.qualifications}
                    onChange={(qualifications) => setPosition(index, { ...position, qualifications })}
                    catalog={catalog}
                    options={shortForms}
                  />
                )}
              </Stack>
            </Paper>
          ))}
          <Button
            size="small"
            startIcon={<AddIcon />}
            disabled={funktionen.length === 0}
            onClick={() =>
              onChange({
                ...rules,
                // Vorgabe: eine Funktion, die schon Stufe ist — sonst legte schon
                // das Hinzufügen eine Stufe an, die beim Umstellen liegen bliebe.
                positions: [
                  ...rules.positions,
                  {
                    funktion:
                      funktionen.find((f) => stageFunktionIds.includes(f.id))?.id ?? funktionen[0].id,
                  },
                ],
              })
            }
            sx={{ alignSelf: 'flex-start' }}
          >
            {t('addPosition')}
          </Button>

          <RankListEditor
            label={t('seatQualifications')}
            value={rules.seatQualifications ?? []}
            onChange={(seatQualifications) => onChange({ ...rules, seatQualifications })}
            catalog={catalog}
            options={shortForms}
          />
          <Typography variant="caption" color="text.secondary">
            {t('seatQualificationsHint')}
          </Typography>
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
