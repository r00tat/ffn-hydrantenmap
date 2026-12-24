'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  deleteOwnAccount,
  type DeleteAccountResult,
} from '../../app/actions/account';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import {
  canSignInWithApple,
  hasAppleProvider,
  isAppleCancellation,
  revokeAppleAccess,
} from '../firebase/appleAuthAdapter';
import { auth } from '../firebase/firebase';

export default function DeleteAccount() {
  const t = useTranslations('profile.deleteAccount');
  const { signOut } = useFirebaseLogin();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DeleteAccountResult['reason']>();

  const close = () => {
    setOpen(false);
    setConfirmation('');
    setError(undefined);
  };

  const remove = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setBusy(true);
    setError(undefined);
    try {
      if (hasAppleProvider(user) && canSignInWithApple()) {
        try {
          await revokeAppleAccess(user);
        } catch (err) {
          if (isAppleCancellation(err)) return;
          // The account goes anyway; access can be ended in the Apple settings.
          console.error('revoking the Apple access failed', err);
        }
      }
      const result = await deleteOwnAccount(await user.getIdToken());
      if (!result.deleted) {
        setError(result.reason ?? 'failed');
        return;
      }
      await signOut();
    } catch (err) {
      console.error('deleting the account failed', err);
      setError('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ mt: 4 }}>
      <Typography variant="h6">{t('title')}</Typography>
      <Button color="error" variant="outlined" onClick={() => setOpen(true)}>
        {t('open')}
      </Button>
      <Dialog open={open} onClose={busy ? undefined : close}>
        <DialogTitle>{t('title')}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>{t('removed')}</DialogContentText>
          <DialogContentText sx={{ mb: 2 }}>{t('kept')}</DialogContentText>
          <TextField
            fullWidth
            autoComplete="off"
            label={t('confirmLabel', { word: t('confirmWord') })}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {t(`errors.${error}`)}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={close} disabled={busy}>
            {t('cancel')}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={remove}
            disabled={
              busy ||
              confirmation.trim().toUpperCase() !== t('confirmWord').toUpperCase()
            }
          >
            {t('confirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
