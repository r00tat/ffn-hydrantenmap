'use client';

import WatchIcon from '@mui/icons-material/Watch';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import {
  getWatchStatus,
  openStoreOnWatch,
  WatchStatus,
} from '../../lib/nativeWear';
import { useSnackbar } from '../providers/SnackbarProvider';

/** Only visible in the Android app with a watch that is reachable right now. */
export default function WatchAppInstall() {
  const t = useTranslations('wear');
  const showSnackbar = useSnackbar();
  const [status, setStatus] = useState<WatchStatus>();

  useEffect(() => {
    let active = true;
    void getWatchStatus().then((next) => {
      if (active) setStatus(next);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!status?.connected) return null;

  const install = async () => {
    try {
      await openStoreOnWatch();
      showSnackbar(t('continueOnWatch'), 'success');
    } catch (error) {
      console.warn('[Wear] opening the store on the watch failed', error);
      showSnackbar(t('openFailed'), 'error');
    }
  };

  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="h6">{t('title')}</Typography>
      <Typography sx={{ mb: 1 }}>
        {status.installed ? t('installed') : t('description')}
      </Typography>
      {!status.installed && (
        <Button
          variant="outlined"
          startIcon={<WatchIcon />}
          onClick={() => void install()}
        >
          {t('install')}
        </Button>
      )}
    </Box>
  );
}
