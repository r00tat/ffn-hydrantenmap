'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import {
  canSignInWithApple,
  hasAppleProvider,
  isAppleCancellation,
  linkApple,
} from '../firebase/appleAuthAdapter';
import AppleSignInButton from '../firebase/AppleSignInButton';
import { auth } from '../firebase/firebase';

/** Lets existing users add Apple instead of ending up with a second account. */
export default function AppleAccountLink() {
  const t = useTranslations('profile.apple');
  const [visible, setVisible] = useState(false);
  const [linked, setLinked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // The user agent is not known while prerendering.
    setVisible(canSignInWithApple());
    setLinked(hasAppleProvider(auth.currentUser));
  }, []);

  if (!visible) return null;

  const link = async () => {
    if (!auth.currentUser) return;
    setBusy(true);
    setFailed(false);
    try {
      await linkApple(auth.currentUser);
      setLinked(true);
    } catch (err) {
      if (!isAppleCancellation(err)) {
        console.error('linking Apple failed', err);
        setFailed(true);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="h6">{t('title')}</Typography>
      {linked ? (
        <Typography variant="body2">{t('linked')}</Typography>
      ) : (
        <>
          <Typography variant="body2" sx={{ mb: 1 }}>
            {t('description')}
          </Typography>
          <AppleSignInButton onClick={link} label={t('link')} disabled={busy} />
        </>
      )}
      {failed && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {t('error')}
        </Alert>
      )}
    </Box>
  );
}
