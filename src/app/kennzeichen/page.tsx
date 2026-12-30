'use client';

import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import LicensePlateQuery from '../../components/Kennzeichen/LicensePlateQuery';

export default function KennzeichenPage() {
  const t = useTranslations('kennzeichen');
  return (
    <Container maxWidth="md" sx={{ mt: 4, mb: 4 }}>
      <Typography variant="h4" component="h1" gutterBottom>
        {t('title')}
      </Typography>
      <LicensePlateQuery />
    </Container>
  );
}
