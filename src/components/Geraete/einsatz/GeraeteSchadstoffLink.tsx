'use client';

import Inventory2Icon from '@mui/icons-material/Inventory2';
import Button from '@mui/material/Button';
import { useTranslations } from 'next-intl';
import { useFirecallId } from '../../../hooks/useFirecall';
import FirecallLink from '../../site/FirecallLink';
import { useFirecallFeature } from '../../../hooks/useFeature';

/**
 * Verweis von der Schadstoff-Seite auf den Einsatz-Abschnitt „Geräte &
 * Material": Schutzanzüge, Filter und Bindemittel werden dort verbraucht, wo
 * die Schadstofflage bearbeitet wird. Ohne Einsatz kein Verweis.
 */
export default function GeraeteSchadstoffLink() {
  const t = useTranslations('geraetEinsatz');
  const firecallId = useFirecallId();
  const hasFeature = useFirecallFeature('geraete');
  if (!firecallId || firecallId === 'unknown' || !hasFeature) return null;
  return (
    <Button
      component={FirecallLink}
      href={`/einsatz/${firecallId}/geraete`}
      variant="outlined"
      startIcon={<Inventory2Icon />}
      sx={{ mb: 2 }}
    >
      {t('schadstoffLink')}
    </Button>
  );
}
