'use client';

import AddIcon from '@mui/icons-material/Add';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { saveEinteilungRules } from '../../../app/groups/einteilungRulesActions';
import { DEFAULT_CREW_FUNKTION } from '../../../common/crewFunktionen';
import { appQualificationShortForms } from '../../../common/crewProposal/appQualifications';
import { firecallToSample } from '../../../common/crewProposal/firecallSamples';
import {
  EMPTY_EINTEILUNG_RULES,
  type EinteilungRules,
  type EinteilungStage,
  type VehicleRules,
  newRequirementId,
  usedShortForms,
  withRequirementFunktionen,
} from '../../../common/crewProposal/einteilungRules';
import { crewVehicleNames } from '../../../common/vehicle-utils';
import useEinteilungRules from '../../../hooks/useEinteilungRules';
import useBlaulichtSmsQualifications from '../../../hooks/useBlaulichtSmsQualifications';
import useFahrtenbuchPersons from '../../../hooks/useFahrtenbuchPersons';
import useFahrtenbuchGroupStandort from '../../../hooks/useFahrtenbuchGroupStandort';
import useFirecallSamples from '../../../hooks/useFirecallSamples';
import useGroupServiceArea from '../../../hooks/useGroupServiceArea';
import useGroupCrewFunktionen from '../../../hooks/useGroupCrewFunktionen';
import { useKostenersatzVehicles } from '../../../hooks/useKostenersatzVehicles';
import { useSnackbar } from '../../providers/SnackbarProvider';
import { shortFormOptions } from './RankListEditor';
import EinteilungPreview from './EinteilungPreview';
import StageEditor from './StageEditor';
import VehicleRulesEditor from './VehicleRulesEditor';

/**
 * Reiter „Einteilungsregeln" auf /ausrueckeordnung: Stufen, Positionen je Fahrzeug und
 * Rang der Personen für den Einteilungsvorschlag (docs/einteilung-vorschlag.md).
 * Qualifikationen kommen aus BlaulichtSMS; gepflegt wird hier nur, was
 * BlaulichtSMS nicht kennt.
 */
export default function EinteilungRulesAdmin({ groupId }: { groupId: string }) {
  const t = useTranslations('einteilungRules');
  const showSnackbar = useSnackbar();
  const { rules: stored, loaded } = useEinteilungRules(groupId);
  const funktionen = useGroupCrewFunktionen(groupId);
  const { vehicles: catalogue } = useKostenersatzVehicles();
  const [draft, setDraft] = useState<EinteilungRules>();
  const [saving, setSaving] = useState(false);
  const qualifications = useBlaulichtSmsQualifications(groupId);
  const { persons } = useFahrtenbuchPersons(groupId);
  const firecalls = useFirecallSamples(groupId);
  const { standort } = useFahrtenbuchGroupStandort(groupId);
  const serviceArea = useGroupServiceArea(groupId);
  // Alarme aus BlaulichtSMS und vergangene Einsätze, diese mit den aktuellen Kürzeln.
  const samples = useMemo(
    () => [
      ...(qualifications?.alarms ?? []),
      ...firecalls.map((f) => firecallToSample(f, qualifications?.recipients ?? [])),
    ],
    [qualifications, firecalls],
  );

  const rules = draft ?? stored ?? EMPTY_EINTEILUNG_RULES;
  const catalog = qualifications?.catalog ?? [];
  // Dazu die Kürzel, die nur in der Einsatzkarte vergeben sind (TEC).
  const shortForms = shortFormOptions(catalog, [
    ...usedShortForms(rules),
    ...appQualificationShortForms(persons),
  ]);
  const selectableFunktionen = funktionen.filter(
    (f) => !f.hidden && f.id !== DEFAULT_CREW_FUNKTION,
  );
  const vehicleNames = useMemo(() => {
    // Anhänger und Aufbauten nehmen keine Personen auf — wie in der Einteilung.
    // Fahrzeuge mit gespeicherten Regeln bleiben, damit nichts unsichtbar wird.
    return crewVehicleNames(
      catalogue,
      rules.vehicles.map((v) => v.vehicleName),
    );
  }, [catalogue, rules.vehicles]);

  const setStages = (stages: EinteilungStage[]) => setDraft({ ...rules, stages });
  // Eine Position zählt nur mit einer Stufe ihrer Funktion — fehlt sie, wird
  // sie hinten angehängt (Reihenfolge oben anpassbar).
  const setVehicle = (vehicle: VehicleRules) => {
    const missing = [...new Set(vehicle.positions.map((p) => p.funktion))].filter(
      (funktion) => !rules.stages.some((s) => s.funktion === funktion),
    );
    setDraft({
      ...rules,
      stages: [...rules.stages, ...missing.map((funktion) => ({ funktion, qualifications: [] }))],
      vehicles: rules.vehicles.some((v) => v.vehicleName === vehicle.vehicleName)
        ? rules.vehicles.map((v) => (v.vehicleName === vehicle.vehicleName ? vehicle : v))
        : [...rules.vehicles, vehicle],
    });
  };
  // Mit der Stufe gehen auch ihre Positionen: Ohne Stufe zählen sie nicht und
  // fielen beim Speichern ohnehin weg.
  const removeStage = (index: number) => {
    const funktion = rules.stages[index].funktion;
    setDraft({
      ...rules,
      stages: rules.stages.filter((_, i) => i !== index),
      vehicles: rules.vehicles.map((v) => ({
        ...v,
        positions: v.positions.filter((p) => p.funktion !== funktion),
      })),
    });
  };
  const unusedFunktion = selectableFunktionen.find(
    (f) => !rules.stages.some((s) => s.funktion === f.id),
  );

  const save = async () => {
    setSaving(true);
    const result = await saveEinteilungRules({ groupId, rules });
    setSaving(false);
    if (result.success) {
      setDraft(undefined);
      showSnackbar(t('saved'), 'success');
    } else {
      showSnackbar(t('saveFailed'), 'error');
    }
  };

  if (!loaded) {
    return <Typography color="text.secondary">{t('loading')}</Typography>;
  }

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 3fr) minmax(0, 2fr)' },
        gap: 3,
        alignItems: 'start',
      }}
    >
      <Stack spacing={3}>
        <Typography color="text.secondary">{t('intro')}</Typography>
        {qualifications?.error && <Alert severity="info">{t('qualificationsUnavailable')}</Alert>}
        {qualifications && !qualifications.error && catalog.length === 0 && (
          <Alert severity="info">{t('noAlarms')}</Alert>
        )}

        <Stack spacing={2}>
          <Typography variant="h5">{t('stagesTitle')}</Typography>
          <Typography color="text.secondary">{t('stagesIntro')}</Typography>
          {rules.stages.map((stage, index) => (
            <StageEditor
              key={index}
              stage={stage}
              index={index}
              total={rules.stages.length}
              funktionen={selectableFunktionen}
              usedFunktionen={rules.stages.map((s) => s.funktion)}
              vehicleNames={vehicleNames}
              dispatchOrders={rules.dispatchOrders ?? []}
              catalog={catalog}
              shortForms={shortForms}
              onChange={(next) => setStages(rules.stages.map((s, i) => (i === index ? next : s)))}
              onMove={(delta) => {
                const next = [...rules.stages];
                const [moved] = next.splice(index, 1);
                next.splice(index + delta, 0, moved);
                setStages(next);
              }}
              onRemove={() => removeStage(index)}
            />
          ))}
          <Button
            startIcon={<AddIcon />}
            disabled={!unusedFunktion}
            onClick={() =>
              unusedFunktion &&
              setStages([...rules.stages, { funktion: unusedFunktion.id, qualifications: [] }])
            }
            sx={{ alignSelf: 'flex-start' }}
          >
            {t('addStage')}
          </Button>
          {/* Anforderung ohne Funktion, etwa „Technik": Plätze am Fahrzeug
              für Personen mit einem Kürzel, die als FM mitfahren. */}
          <Button
            startIcon={<AddIcon />}
            onClick={() =>
              setStages([
                ...rules.stages,
                {
                  funktion: newRequirementId(rules.stages),
                  requirement: t('requirementDefaultName'),
                  qualifications: [],
                },
              ])
            }
            sx={{ alignSelf: 'flex-start' }}
          >
            {t('addRequirement')}
          </Button>
        </Stack>

        <Stack spacing={1}>
          <Typography variant="h5">{t('vehiclesTitle')}</Typography>
          <Typography color="text.secondary">{t('vehiclesIntro')}</Typography>
          {vehicleNames.map((name) => (
            <VehicleRulesEditor
              key={name}
              vehicleName={name}
              value={rules.vehicles.find((v) => v.vehicleName === name)}
              funktionen={withRequirementFunktionen(selectableFunktionen, rules)}
              stageFunktionIds={rules.stages.map((s) => s.funktion)}
              catalog={catalog}
              shortForms={shortForms}
              onChange={setVehicle}
            />
          ))}
        </Stack>

        <Stack direction="row" spacing={2} sx={{ justifyContent: 'flex-end' }}>
          {draft && (
            <Button onClick={() => setDraft(undefined)} disabled={saving}>
              {t('discard')}
            </Button>
          )}
          <Button variant="contained" onClick={save} disabled={!draft || saving}>
            {t('save')}
          </Button>
        </Stack>
      </Stack>
      <EinteilungPreview
        rules={rules}
        funktionen={funktionen}
        catalog={catalog}
        alarms={samples}
        personal={persons}
        vehicleNames={vehicleNames}
        station={standort}
        serviceArea={serviceArea}
      />
    </Box>
  );
}
