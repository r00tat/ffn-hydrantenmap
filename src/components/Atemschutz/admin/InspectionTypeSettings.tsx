'use client';

import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { v4 as uuid } from 'uuid';
import { ATEMSCHUTZ_GERAET_TYPEN, type AtemschutzGeraetTyp } from '../../../common/atemschutz';
import type { CheckPoint, InspectionType } from '../../../common/atemschutzInspection';
import { useInspectionTypes } from '../../../hooks/useAtemschutzInspections';
import OnlineOnly from '../../site/OnlineOnly';
import { saveInspectionTypes } from '../inspectionActions';
import useInspectionError from '../useInspectionError';

/** The inspection types of a group (`atemschutz.pruefen`). */
export default function InspectionTypeSettings({ groupId }: { groupId: string }) {
  const { types, loaded } = useInspectionTypes(groupId);
  // The form starts from the loaded state; before that, saving would replace
  // the types of the group with an empty list.
  return loaded ? <TypeForm groupId={groupId} initial={types} /> : <CircularProgress />;
}

function TypeForm({ groupId, initial }: { groupId: string; initial: InspectionType[] }) {
  const t = useTranslations('atemschutz');
  const errorText = useInspectionError();
  const [types, setTypes] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string>();

  const patchType = (id: string, patch: Partial<InspectionType>) => {
    setSaved(false);
    setTypes((prev) => prev.map((type) => (type.id === id ? { ...type, ...patch } : type)));
  };
  const setPoints = (type: InspectionType, typ: AtemschutzGeraetTyp, points: CheckPoint[]) =>
    patchType(type.id, { checks: { ...type.checks, [typ]: points } });

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    setError(undefined);
    try {
      const result = await saveInspectionTypes(groupId, types);
      if (result.success) setSaved(true);
      else setError(errorText(result.error));
    } catch (err) {
      console.error('saveInspectionTypes failed', err);
      setError(errorText('saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack spacing={2}>
      <Typography color="text.secondary">{t('pruefung.settings.intro')}</Typography>
      <Box>
        {types.map((type) => (
          <Accordion key={type.id} slotProps={{ transition: { unmountOnExit: true } }}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography color={type.active ? undefined : 'text.disabled'}>{type.name}</Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Stack spacing={2}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    fullWidth
                    required
                    label={t('pruefung.settings.name')}
                    value={type.name}
                    onChange={(e) => patchType(type.id, { name: e.target.value })}
                  />
                  <TextField
                    fullWidth
                    type="number"
                    label={t('pruefung.settings.interval')}
                    helperText={t('pruefung.settings.intervalHint')}
                    value={type.intervalMonths ?? ''}
                    onChange={(e) =>
                      patchType(type.id, {
                        intervalMonths: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        checked={type.active}
                        onChange={(e) => patchType(type.id, { active: e.target.checked })}
                      />
                    }
                    label={t('pruefung.settings.active')}
                  />
                </Stack>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  {(['only', 'except'] as const).map((field) => (
                    <TextField
                      key={field}
                      fullWidth
                      label={t(`pruefung.settings.${field}`)}
                      helperText={t(`pruefung.settings.${field}Hint`)}
                      value={type[field] ?? ''}
                      onChange={(e) => patchType(type.id, { [field]: e.target.value })}
                    />
                  ))}
                </Stack>
                {ATEMSCHUTZ_GERAET_TYPEN.map((typ) => {
                  const points = type.checks[typ] ?? [];
                  const patchPoint = (id: string, patch: Partial<CheckPoint>) =>
                    setPoints(
                      type,
                      typ,
                      points.map((p) => (p.id === id ? { ...p, ...patch } : p)),
                    );
                  return (
                    <Box key={typ} role="group" aria-label={t(`typ.${typ}`)}>
                      <Typography variant="subtitle2">
                        {`${t('pruefung.settings.points')}: ${t(`typ.${typ}`)}`}
                      </Typography>
                      {points.length > 0 && !!type.intervalMonths && (
                        <FormControlLabel
                          control={
                            <Switch
                              size="small"
                              checked={!type.optional?.includes(typ)}
                              onChange={(e) =>
                                patchType(type.id, {
                                  optional: e.target.checked
                                    ? type.optional?.filter((entry) => entry !== typ)
                                    : [...(type.optional ?? []), typ],
                                })
                              }
                            />
                          }
                          label={t('pruefung.settings.due')}
                        />
                      )}
                      <Stack spacing={1} sx={{ mt: 1 }}>
                        {points.map((point) => (
                          <Stack key={point.id} direction="row" spacing={1}>
                            <TextField
                              fullWidth
                              size="small"
                              label={t('pruefung.settings.point')}
                              value={point.label}
                              onChange={(e) => patchPoint(point.id, { label: e.target.value })}
                            />
                            <TextField
                              size="small"
                              label={t('pruefung.settings.unit')}
                              placeholder={t('pruefung.settings.unitHint')}
                              value={point.unit ?? ''}
                              onChange={(e) => patchPoint(point.id, { unit: e.target.value })}
                              sx={{ width: 120, flexShrink: 0 }}
                            />
                            <IconButton
                              aria-label={t('pruefung.settings.removePoint', { name: point.label })}
                              onClick={() =>
                                setPoints(
                                  type,
                                  typ,
                                  points.filter((p) => p.id !== point.id),
                                )
                              }
                            >
                              <DeleteIcon />
                            </IconButton>
                          </Stack>
                        ))}
                        <Box>
                          <Button
                            size="small"
                            startIcon={<AddIcon />}
                            onClick={() =>
                              setPoints(type, typ, [...points, { id: uuid(), label: '' }])
                            }
                          >
                            {t('pruefung.settings.addPoint')}
                          </Button>
                        </Box>
                      </Stack>
                    </Box>
                  );
                })}
                <Box>
                  <Button
                    color="error"
                    startIcon={<DeleteIcon />}
                    onClick={() => {
                      setSaved(false);
                      setTypes((prev) => prev.filter((entry) => entry.id !== type.id));
                    }}
                  >
                    {t('pruefung.settings.removeType')}
                  </Button>
                </Box>
              </Stack>
            </AccordionDetails>
          </Accordion>
        ))}
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {saved && <Alert severity="success">{t('pruefung.settings.saved')}</Alert>}
      <Stack direction="row" spacing={2}>
        <Button
          startIcon={<AddIcon />}
          onClick={() => {
            setSaved(false);
            setTypes((prev) => [
              ...prev,
              { id: uuid(), name: t('pruefung.settings.newType'), active: true, checks: {} },
            ]);
          }}
        >
          {t('pruefung.settings.addType')}
        </Button>
        <OnlineOnly>
          <Button variant="contained" disabled={saving} onClick={handleSave}>
            {t('pruefung.settings.save')}
          </Button>
        </OnlineOnly>
      </Stack>
    </Stack>
  );
}
