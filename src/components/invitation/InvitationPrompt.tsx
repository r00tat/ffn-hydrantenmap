'use client';

import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { getMyInvitationsAction } from '../../app/groups/invitationActions';
import type {
  AcceptInvitationError,
  InvitationPreview,
} from '../../common/groupInvitation';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { isOffline } from '../../lib/connectivity';
import { auth } from '../firebase/firebase';
import {
  acceptInvitation,
  declineInvitation,
  openAppWithNewPermissions,
} from './answerInvitation';
import InvitationText from './InvitationText';

/**
 * Asks after signing in whether to join a group the address of the account was
 * invited to. Also for accounts that are not approved yet. "Later" keeps the
 * invitation open until the next start.
 */
export default function InvitationPrompt() {
  const t = useTranslations('invitation');
  const { hasFirebaseUser, uid, firecall } = useFirebaseLogin();
  const [found, setFound] = useState<{ uid: string; invitations: InvitationPreview[] }>();
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState<string | undefined>();
  const [problem, setProblem] = useState<AcceptInvitationError | 'failed' | undefined>();

  useEffect(() => {
    // Guests of a firecall never belong to a group.
    if (!hasFirebaseUser || !uid || firecall || isOffline()) return;
    let active = true;
    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        const invitations = await getMyInvitationsAction(token);
        if (active) setFound({ uid, invitations });
      } catch (err) {
        // Asked again on the next start.
        console.warn('loading group invitations failed', err);
      }
    })();
    return () => {
      active = false;
    };
  }, [hasFirebaseUser, uid, firecall]);

  const invitation = found && found.uid === uid ? found.invitations[0] : undefined;

  const next = () => {
    setProblem(undefined);
    setFound((prev) => prev && { ...prev, invitations: prev.invitations.slice(1) });
  };

  const answer = async (action: () => Promise<void>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await action();
    } catch (err) {
      console.error('answering the invitation failed', err);
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  };

  if (!hasFirebaseUser) return null;

  // First answer every invitation, then load the app once with the new groups.
  if (!invitation) {
    if (joined === undefined) return null;
    return (
      <Dialog open>
        <DialogTitle>{t('title')}</DialogTitle>
        <DialogContent>
          <Alert severity="success">{t('joined', { group: joined })}</Alert>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={openAppWithNewPermissions}>
            {t('openApp')}
          </Button>
        </DialogActions>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={busy ? undefined : next}>
      <DialogTitle>{t('title')}</DialogTitle>
      <DialogContent>
        <InvitationText invitation={invitation} />
        {problem && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {t(`errors.${problem}`)}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button
          color="warning"
          disabled={busy}
          onClick={() =>
            answer(async () => {
              await declineInvitation(invitation.token);
              next();
            })
          }
        >
          {t('decline')}
        </Button>
        <Button disabled={busy} onClick={next}>
          {t('later')}
        </Button>
        <Button
          variant="contained"
          disabled={busy}
          onClick={() =>
            answer(async () => {
              const result = await acceptInvitation(invitation.token);
              if (!result.success) {
                setProblem(result.error);
                return;
              }
              setJoined((prev) => (prev ? `${prev}, ${result.groupName}` : result.groupName));
              next();
            })
          }
        >
          {t('join')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
