'use client';

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { getInvitationAction } from '../../app/groups/invitationActions';
import type {
  AcceptInvitationError,
  InvitationPreview,
} from '../../common/groupInvitation';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import LoginUi from '../pages/LoginUi';
import { acceptInvitation, openAppWithNewPermissions } from './answerInvitation';
import InvitationText from './InvitationText';

type Problem = AcceptInvitationError | 'failed';

/**
 * Behind the link of an invitation. Works signed out as well: registering
 * happens on this page, so the question follows right after it.
 */
export default function InvitationPage({ token }: { token: string }) {
  const t = useTranslations('invitation');
  const { isSignedIn, hasFirebaseUser, email } = useFirebaseLogin();
  const [invitation, setInvitation] = useState<InvitationPreview | undefined>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | undefined>();
  const [joined, setJoined] = useState<string | undefined>();

  useEffect(() => {
    let active = true;
    getInvitationAction(token)
      .then((result) => {
        if (!active) return;
        setInvitation(result);
        if (!result) setProblem('unknown');
      })
      .catch(() => active && setProblem('failed'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [token]);

  const join = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      const result = await acceptInvitation(token);
      if (result.success) setJoined(result.groupName);
      else setProblem(result.error);
    } catch (err) {
      console.error('accepting the invitation failed', err);
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  };

  const open = invitation?.status === 'active';

  return (
    <Container maxWidth="sm" sx={{ py: 3 }}>
      <Typography variant="h4" gutterBottom>
        {t('title')}
      </Typography>
      {loading && <CircularProgress />}
      {problem && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {t(`errors.${problem}`)}
        </Alert>
      )}
      {joined !== undefined ? (
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <Alert severity="success">{t('joined', { group: joined })}</Alert>
          <Button variant="contained" onClick={openAppWithNewPermissions}>
            {t('openApp')}
          </Button>
        </Stack>
      ) : (
        invitation && (
          <Paper variant="outlined" sx={{ p: 2 }}>
            <InvitationText invitation={invitation} />
            {invitation.status !== 'active' && !problem && (
              <Alert severity="warning" sx={{ mt: 2 }}>
                {t(`errors.${invitation.status}`)}
              </Alert>
            )}
            {open && isSignedIn && (
              <Stack spacing={1} sx={{ mt: 2, alignItems: 'flex-start' }}>
                <Typography variant="body2" color="text.secondary">
                  {t('signedInAs', { email: email ?? '' })}
                </Typography>
                <Stack direction="row" spacing={1}>
                  <Button
                    variant="contained"
                    onClick={join}
                    // The cached sign-in shows first, without a token yet.
                    disabled={busy || !hasFirebaseUser}
                  >
                    {t('join')}
                  </Button>
                  <Button href="/" disabled={busy}>
                    {t('later')}
                  </Button>
                </Stack>
              </Stack>
            )}
            {open && !isSignedIn && (
              <Typography sx={{ mt: 2 }}>
                {t(invitation.personal ? 'signInPersonal' : 'signIn')}
              </Typography>
            )}
          </Paper>
        )
      )}
      {open && !isSignedIn && <LoginUi />}
    </Container>
  );
}
