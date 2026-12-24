'use client';

import { Capacitor } from '@capacitor/core';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import AppleSignInButton from './AppleSignInButton';
import {
  canSignInWithApple,
  isAppleCancellation,
  signInWithApple,
} from './appleAuthAdapter';
import { auth } from './firebase';
import GoogleSignInButton from './GoogleSignInButton';
import { signInWithGoogle } from './googleAuthAdapter';

export default function NativeLoginPanel() {
  const t = useTranslations('login');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const signIn = useCallback(
    async (method: () => Promise<unknown>) => {
      setError(undefined);
      setIsSigningIn(true);
      try {
        await method();
      } catch (err) {
        if (isAppleCancellation(err)) return;
        console.error('native login failed', err);
        setError(
          (err as { code?: string }).code ===
            'auth/account-exists-with-different-credential'
            ? t('accountExists')
            : (err as Error).message || String(err),
        );
      } finally {
        setIsSigningIn(false);
      }
    },
    [t],
  );

  // With Apple next to it, the button has to name its provider.
  const withApple = canSignInWithApple();
  const platformLabel =
    Capacitor.getPlatform() === 'ios' ? 'iOS Login' : 'Android Login';
  const googleLabel = withApple ? t('signInWithGoogle') : platformLabel;

  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <GoogleSignInButton
        onClick={() => signIn(() => signInWithGoogle(auth))}
        label={isSigningIn ? `${googleLabel} …` : googleLabel}
      />
      {withApple && (
        <AppleSignInButton
          onClick={() => signIn(() => signInWithApple(auth))}
          label={t('signInWithApple')}
          disabled={isSigningIn}
        />
      )}
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
