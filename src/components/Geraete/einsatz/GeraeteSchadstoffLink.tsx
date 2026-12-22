'use client';

import Inventory2Icon from '@mui/icons-material/Inventory2';
import Button from '@mui/material/Button';
import { useTranslations } from 'next-intl';
import { useFirecallId } from '../../../hooks/useFirecall';
import FirecallLink from '../../site/FirecallLink';
import { useFirecallFeature } from '../../../hooks/useFeature';

/**
 * Link from the hazmat database to the equipment section of the firecall, for
 * suits, filters and binding agents. Not in the hazmat layout: it would sit
 * above every measurement and calculator, where it is out of place.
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
      sx={{ mt: 3, display: 'flex', width: 'fit-content' }}
    >
      {t('schadstoffLink')}
    </Button>
  );
}
