'use client';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import type { PlanObjekt } from '../../common/objektplan/objektArt';
import {
  matchRisikoObjekte,
  type RisikoObjektMatch,
  type RisikoObjektMatchQuery,
} from '../../common/objektplan/risikoobjektMatch';
import useFirecallLocations from '../../hooks/useFirecallLocations';
import type { Firecall, FirecallLocation } from '../firebase/firestore';
import ObjektplanDialog from './ObjektplanDialog';
import { usePlanObjekte } from './usePlanObjekte';
import ObjektArtChip from './ObjektArtChip';

/** Abfrage aus Einsatz und Einsatzorten: Lagen, Texte, Adressen. */
export function buildMatchQuery(
  firecall: Firecall,
  locations: Partial<FirecallLocation>[],
): RisikoObjektMatchQuery {
  const positions = [firecall, ...locations]
    .filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number')
    .map((p) => ({ lat: p.lat as number, lng: p.lng as number }));
  const texts = [
    firecall.name,
    firecall.description,
    ...locations.flatMap((l) => [l.name, l.description]),
  ].filter((t): t is string => typeof t === 'string' && t.trim() !== '');
  const addresses = locations
    .filter((l) => l.street?.trim())
    .map((l) => ({ street: l.street as string, number: l.number }));
  const placeNames = [firecall.fw, ...locations.map((l) => l.city)].filter(
    (p): p is string => typeof p === 'string' && p.trim() !== '',
  );
  return { positions, texts, addresses, placeNames };
}

/** Objects that may belong to the firecall, best match first. */
export function useRisikoobjektMatches(firecall: Firecall): RisikoObjektMatch<PlanObjekt>[] {
  const { records } = usePlanObjekte();
  const { locations } = useFirecallLocations();
  return useMemo(
    () => matchRisikoObjekte(records, buildMatchQuery(firecall, locations)),
    [records, firecall, locations],
  );
}

/** The matches with their reasons; a click opens the plans. */
export function RisikoobjektMatchList({ matches }: { matches: RisikoObjektMatch<PlanObjekt>[] }) {
  const t = useTranslations('risikoobjektMatch');
  const [selected, setSelected] = useState<PlanObjekt | null>(null);

  const distanceLabel = (m: number) =>
    m < 50
      ? t('distanceNear')
      : m < 1000
        ? t('distance', { meters: Math.round(m / 10) * 10 })
        : t('distanceKm', { km: (m / 1000).toFixed(1).replace('.', ',') });

  return (
    <>
      <List dense>
        {matches.map((m) => (
          <ListItemButton key={`${m.objekt.art}/${m.objekt.id}`} divider onClick={() => setSelected(m.objekt)}>
            <ListItemText
              primary={m.objekt.name}
              secondary={[m.objekt.adresse, m.objekt.risikogruppe].filter(Boolean).join(' · ')}
            />
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, justifyContent: 'flex-end', ml: 1 }}>
              <ObjektArtChip art={m.objekt.art} />
              {m.address && (
                <Chip
                  size="small"
                  color={m.address === 'exact' ? 'primary' : 'default'}
                  label={m.address === 'exact' ? t('reasonAddress') : t('reasonStreet')}
                />
              )}
              {m.name && <Chip size="small" color="primary" label={t('reasonName')} />}
              {m.distanceM !== undefined && (
                <Chip size="small" variant="outlined" label={distanceLabel(m.distanceM)} />
              )}
            </Box>
          </ListItemButton>
        ))}
      </List>
      {selected && (
        <ObjektplanDialog open onClose={() => setSelected(null)} objekt={selected} />
      )}
    </>
  );
}

/**
 * Mögliche Risikoobjekte und gefährdete Objekte zum Einsatz, gefunden über
 * Lage, Adresse und Name. Gelesen wie auf der Seite /risikoobjekte
 * (`usePlanObjekte`); der Firestore-Cache hält die Liste auch offline. Ohne
 * Treffer zeigt die Komponente nichts. Hintergrund: docs/objektplaene.md.
 */
export default function RisikoobjektMatches({ firecall }: { firecall: Firecall }) {
  const t = useTranslations('risikoobjektMatch');
  const matches = useRisikoobjektMatches(firecall);
  if (matches.length === 0) return null;
  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="h6" component="h2">
        {t('title')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t('hint')}
      </Typography>
      <RisikoobjektMatchList matches={matches} />
    </Box>
  );
}
