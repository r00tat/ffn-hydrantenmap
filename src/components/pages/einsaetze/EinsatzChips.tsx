'use client';

import DirectionsCarIcon from '@mui/icons-material/DirectionsCar';
import Chip from '@mui/material/Chip';
import { useTranslations } from 'next-intl';
import { useGroupFeature } from '../../../hooks/useFeature';
import { Firecall } from '../../firebase/firestore';
import FirecallLink from '../../site/FirecallLink';

/** Statusmarken eines Einsatzes: Art, Nur lesen, Archiv, Fahrtenbuch. */
export default function EinsatzChips({ einsatz }: { einsatz: Firecall }) {
  const t = useTranslations();
  const hasFahrtenbuch = useGroupFeature(einsatz.group, 'fahrtenbuch');
  return (
    <>
      {einsatz.art && einsatz.art !== 'einsatz' && (
        <Chip
          size="small"
          variant="outlined"
          label={t(`firecallArt.${einsatz.art}`)}
          sx={{ ml: 1 }}
        />
      )}
      {einsatz.readOnly && (
        <Chip
          size="small"
          variant="outlined"
          color="warning"
          label={t('einsaetze.readOnly')}
          sx={{ ml: 1 }}
        />
      )}
      {einsatz.archive?.status === 'archived' && (
        <Chip
          component="a"
          href={einsatz.archive.folderUrl}
          target="_blank"
          rel="noopener noreferrer"
          clickable
          size="small"
          color="info"
          variant="outlined"
          label={t('einsaetze.archived')}
          sx={{ ml: 1 }}
        />
      )}
      {/* Nur der positive Fall: Ein Einsatz, für den nie eine Fahrt
          geschrieben wurde, trägt das Feld gar nicht — „0 Fahrten" wäre
          dort eine Behauptung, die auch für einen Einsatz von vor der
          Zählung gälte, dessen Fahrten längst im Fahrtenbuch stehen.
          Fehlender Chip heißt „nichts bekannt", nicht „keine Fahrten".
          Nachgezogen wird der Zähler beim Öffnen der Einsatzseite. */}
      {hasFahrtenbuch && !!einsatz.fahrtenbuchEntryCount && (
        <Chip
          component={FirecallLink}
          href={`/einsatz/${einsatz.id}/fahrtenbuch`}
          clickable
          size="small"
          color="success"
          variant="outlined"
          icon={<DirectionsCarIcon />}
          sx={{ ml: 1 }}
          label={t('einsaetze.fahrtenRecorded', {
            count: einsatz.fahrtenbuchEntryCount,
          })}
        />
      )}
    </>
  );
}
