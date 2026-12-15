'use client';

import PlaceIcon from '@mui/icons-material/Place';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCan } from '../../hooks/usePermissions';

/**
 * Verweis auf „Standort & Einsatzgebiet" der Gruppe — dort, wo eigene
 * Feuerwehr und Standort früher gepflegt wurden (Fahrtenbuch-Verwaltung).
 */
export default function GroupLocationLink({ groupId }: { groupId: string }) {
  const t = useTranslations('groupLocation');
  const allowed = useCan(groupId, 'gruppe.manage');
  if (!allowed) return null;

  return (
    <Paper sx={{ p: 3 }}>
      <Typography variant="h6" gutterBottom>
        {t('title')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t('linkHint')}
      </Typography>
      <Button
        component={Link}
        href={`/groups/${encodeURIComponent(groupId)}/standort`}
        variant="outlined"
        startIcon={<PlaceIcon />}
      >
        {t('manageLink')}
      </Button>
    </Paper>
  );
}
