'use client';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useAiConsent } from './AiConsentProvider';

/** Profile section: revoking has to be as easy as agreeing. */
export default function AiConsentSetting() {
  const t = useTranslations('aiConsent');
  const { granted, ensureConsent, revoke } = useAiConsent();
  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="h6">{t('settingTitle')}</Typography>
      <Typography sx={{ mb: 1 }}>
        {granted ? t('settingGranted') : t('settingMissing')}
      </Typography>
      <Button
        variant="outlined"
        onClick={() => (granted ? revoke() : void ensureConsent())}
      >
        {granted ? t('revoke') : t('review')}
      </Button>
    </Box>
  );
}
