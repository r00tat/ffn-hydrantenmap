'use client';

import DeleteIcon from '@mui/icons-material/Delete';
import MapIcon from '@mui/icons-material/Map';
import SearchIcon from '@mui/icons-material/Search';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import {
  findMunicipalityBoundaries,
  saveGroupServiceArea,
  type BoundaryCandidate,
} from '../../app/groups/serviceAreaActions';
import {
  DEFAULT_SERVICE_RADIUS_M,
  type Position,
  type ServiceArea,
} from '../../common/crewProposal/serviceArea';
import useFahrtenbuchGroupStandort from '../../hooks/useFahrtenbuchGroupStandort';
import useGroupFeuerwehrName from '../../hooks/useGroupFeuerwehrName';
import useGroupServiceArea from '../../hooks/useGroupServiceArea';

// Leaflet greift beim Laden auf `window` zu — nur im Browser laden.
const ServiceAreaMapDialog = dynamic(() => import('./ServiceAreaMapDialog'), {
  ssr: false,
});

/**
 * Einsatzgebiet der Gruppe: Polygon auf der Karte, sonst Umkreis um das
 * Feuerwehrhaus. Entscheidet, ob ein Alarm „überörtlich" ist, wenn der
 * Alarmtext den eigenen Ort nicht nennt (docs/einteilung-vorschlag.md).
 */
export default function ServiceAreaSettings({ groupId }: { groupId: string }) {
  const t = useTranslations('groupLocation');
  const { standort } = useFahrtenbuchGroupStandort(groupId);
  const loaded = useGroupServiceArea(groupId);
  // Bearbeitet wird ein Entwurf; bis zur ersten Änderung gilt der geladene Stand.
  const [draft, setDraft] = useState<ServiceArea>();
  const [radiusText, setRadiusText] = useState<string>();
  const [mapOpen, setMapOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ severity: 'success' | 'error'; text: string }>();
  // Suche in OpenStreetMap, vorbelegt mit dem Namen der eigenen Feuerwehr.
  const feuerwehrName = useGroupFeuerwehrName(groupId);
  const [osmQuery, setOsmQuery] = useState<string>();
  const osmValue = osmQuery ?? feuerwehrName ?? '';
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<BoundaryCandidate[]>();

  const area = draft ?? loaded ?? {};
  const polygon = area.polygon ?? [];
  const radiusM = area.radiusM ?? DEFAULT_SERVICE_RADIUS_M;
  const radiusValue = radiusText ?? String(radiusM / 1000);
  const radiusKm = Number(radiusValue.replace(',', '.'));
  const radiusInvalid = !Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > 100;

  const update = (patch: Partial<ServiceArea>) => setDraft({ ...area, ...patch });

  const searchOsm = async () => {
    setSearching(true);
    setFeedback(undefined);
    const result = await findMunicipalityBoundaries({ groupId, query: osmValue });
    setSearching(false);
    if (result.success) {
      setCandidates(result.candidates ?? []);
    } else {
      setCandidates(undefined);
      setFeedback({ severity: 'error', text: t('osmFailed') });
    }
  };

  // `nextPolygon` beim Speichern aus der Karte: Der Entwurf ist dann noch
  // nicht nachgezogen.
  const save = async (nextPolygon: readonly Position[] = polygon) => {
    setSaving(true);
    setFeedback(undefined);
    const result = await saveGroupServiceArea({
      groupId,
      area: {
        polygon: nextPolygon.length >= 3 ? [...nextPolygon] : undefined,
        radiusM: radiusInvalid ? radiusM : Math.round(radiusKm * 1000),
      },
    });
    setSaving(false);
    if (result.success) {
      setDraft(undefined);
      setRadiusText(undefined);
      setFeedback({ severity: 'success', text: t('saved') });
    } else {
      setFeedback({ severity: 'error', text: t('saveFailed') });
    }
  };

  return (
    <Paper sx={{ p: 3 }}>
      {feedback && (
        <Alert severity={feedback.severity} sx={{ mb: 2 }} onClose={() => setFeedback(undefined)}>
          {feedback.text}
        </Alert>
      )}
      <Typography variant="h6" gutterBottom>
        {t('areaTitle')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t('areaHint')}
      </Typography>

      <Typography sx={{ mb: 2 }}>
        {polygon.length >= 3
          ? t('polygonSet', { count: polygon.length })
          : t('polygonNone', { km: radiusM / 1000 })}
      </Typography>

      <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
        <Button variant="outlined" startIcon={<MapIcon />} onClick={() => setMapOpen(true)}>
          {t('drawOnMap')}
        </Button>
        {polygon.length > 0 && (
          <Button
            variant="outlined"
            color="error"
            startIcon={<DeleteIcon />}
            onClick={() => update({ polygon: undefined })}
          >
            {t('deletePolygon')}
          </Button>
        )}
      </Stack>

      <Typography variant="subtitle2" gutterBottom>
        {t('osmTitle')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {t('osmHint')}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ mb: 1, alignItems: 'center' }}>
        <TextField
          size="small"
          label={t('osmQuery')}
          value={osmValue}
          onChange={(e) => setOsmQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && osmValue.trim()) void searchOsm();
          }}
          sx={{ flex: 1, maxWidth: 400 }}
        />
        <Button
          variant="outlined"
          startIcon={<SearchIcon />}
          onClick={searchOsm}
          disabled={searching || !osmValue.trim()}
        >
          {t('osmSearch')}
        </Button>
      </Stack>
      {candidates && !candidates.length && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t('osmNone')}
        </Typography>
      )}
      {candidates && candidates.length > 0 && (
        <List dense sx={{ mb: 2 }} aria-label={t('osmResults')}>
          {candidates.map((candidate, index) => (
            <ListItemButton
              key={index}
              onClick={() => {
                update({ polygon: candidate.polygon });
                setCandidates(undefined);
                setMapOpen(true);
              }}
            >
              <ListItemText
                primary={candidate.name}
                secondary={t('osmCandidate', {
                  kind: candidate.kind,
                  count: candidate.polygon.length,
                })}
              />
            </ListItemButton>
          ))}
        </List>
      )}

      <TextField
        label={t('radius')}
        sx={{ maxWidth: 280, mt: 2 }}
        value={radiusValue}
        onChange={(e) => {
          setRadiusText(e.target.value);
          setDraft(area);
        }}
        error={radiusInvalid}
        helperText={radiusInvalid ? t('radiusInvalid') : t('radiusHint')}
        slotProps={{
          input: { endAdornment: <InputAdornment position="end">km</InputAdornment> },
          htmlInput: { inputMode: 'decimal' },
        }}
      />

      <Stack direction="row" sx={{ mt: 2 }}>
        <Button
          variant="contained"
          onClick={() => save()}
          disabled={saving || radiusInvalid || draft === undefined}
        >
          {t('saveArea')}
        </Button>
      </Stack>

      {mapOpen && (
        <ServiceAreaMapDialog
          open
          initial={polygon}
          station={standort as Position}
          radiusM={radiusInvalid ? radiusM : radiusKm * 1000}
          onClose={() => setMapOpen(false)}
          // Speichert sofort: Wer auf der Karte bestätigt, erwartet das Gebiet
          // gespeichert und nicht als Entwurf, der noch einen zweiten Knopf
          // braucht.
          onConfirm={(points) => {
            update({ polygon: points.length >= 3 ? points : undefined });
            setMapOpen(false);
            void save(points);
          }}
        />
      )}
    </Paper>
  );
}
