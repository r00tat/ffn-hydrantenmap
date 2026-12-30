'use client';

import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import RescueSheetSearch from '../../components/Rettungskarten/RescueSheetSearch';

export default function RettungskartenPage() {
  const t = useTranslations('rettungskarten');
  return (
    <Container maxWidth="md" sx={{ mt: 4, mb: 4 }}>
      <Typography variant="h4" component="h1" gutterBottom>
        {t('title')}
      </Typography>
      <RescueSheetSearch />
    </Container>
  );
}
