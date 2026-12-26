'use client';

import RefreshIcon from '@mui/icons-material/Refresh';
import WatchIcon from '@mui/icons-material/Watch';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import {
  getWatchStatus,
  openStoreOnWatch,
  WatchStatus,
} from '../../lib/nativeWear';
import { useSnackbar } from '../providers/SnackbarProvider';

/** Setting up the watch app: what is missing and the next step. Android app only. */
export default function WatchAppInstall() {
  const t = useTranslations('wear');
  const showSnackbar = useSnackbar();
  const [status, setStatus] = useState<WatchStatus | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let active = true;
    const check = () =>
      void getWatchStatus().then((next) => {
        if (active) setStatus(next);
      });
    // Coming back from the Bluetooth settings or the app of the watch.
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const checkAgain = useCallback(async () => {
    setChecking(true);
    setStatus(await getWatchStatus());
    setChecking(false);
  }, []);

  if (!status) return null;

  const install = async () => {
    try {
      await openStoreOnWatch();
      showSnackbar(t('continueOnWatch'), 'success');
    } catch (error) {
      console.warn('[Wear] opening the store on the watch failed', error);
      showSnackbar(t('openFailed'), 'error');
    }
  };

  const canInstall = status.connected && !status.installed;
  const [state, steps] = status.installed
    ? [t('installed'), t('installedSteps')]
    : status.connected
      ? [t('description'), t('installSteps')]
      : [t('noWatch'), t('noWatchSteps')];

  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="h6">{t('title')}</Typography>
      <Typography>{state}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {steps}
      </Typography>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {canInstall && (
          <Button
            variant="contained"
            startIcon={<WatchIcon />}
            onClick={() => void install()}
          >
            {t('install')}
          </Button>
        )}
        <Button
          variant="outlined"
          startIcon={<RefreshIcon />}
          disabled={checking}
          onClick={() => void checkAgain()}
        >
          {checking ? t('checking') : t('checkAgain')}
        </Button>
      </Stack>
    </Box>
  );
}
