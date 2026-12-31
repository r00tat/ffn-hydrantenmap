'use client';

import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteIcon from '@mui/icons-material/Delete';
import LinkIcon from '@mui/icons-material/Link';
import SendIcon from '@mui/icons-material/Send';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import {
  createInvitationLinkAction,
  deleteInvitationAction,
  inviteByEmailAction,
  listInvitationsAction,
} from '../../app/groups/invitationActions';
import {
  INVITATION_VALIDITY_DAYS,
  type GroupInvitationEntry,
  type InvitationValidityDays,
} from '../../common/groupInvitation';
import ConfirmDialog from '../dialogs/ConfirmDialog';

type Feedback = { severity: 'success' | 'warning' | 'error'; text: string };

/**
 * Inviting into the group, by the complete mail address or by link. There is no
 * search on purpose: it would show a group admin the users of other groups.
 */
export default function GroupInvitations({ groupId }: { groupId: string }) {
  const t = useTranslations('groupInvitations');
  const format = useFormatter();
  const [invitations, setInvitations] = useState<GroupInvitationEntry[]>([]);
  const [email, setEmail] = useState('');
  const [validityDays, setValidityDays] = useState<InvitationValidityDays>(7);
  const [multiUse, setMultiUse] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | undefined>();
  const [deleting, setDeleting] = useState<GroupInvitationEntry | undefined>();

  useEffect(() => {
    let active = true;
    listInvitationsAction(groupId)
      .then((list) => active && setInvitations(list))
      .catch((err) => {
        console.error('loading invitations failed', err);
        if (active) setFeedback({ severity: 'error', text: t('failed') });
      });
    return () => {
      active = false;
    };
  }, [groupId, t]);

  const run = async (action: () => Promise<Feedback | undefined>) => {
    setBusy(true);
    setFeedback(undefined);
    try {
      setFeedback(await action());
      setInvitations(await listInvitationsAction(groupId));
    } catch (err) {
      console.error('invitation action failed', err);
      setFeedback({ severity: 'error', text: t('failed') });
    } finally {
      setBusy(false);
    }
  };

  const copy = async (url: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      return false;
    }
  };

  const invite = () =>
    run(async () => {
      const result = await inviteByEmailAction(groupId, email);
      if (!result.success) return { severity: 'error', text: t('invalidEmail') };
      setEmail('');
      return result.mailSent
        ? { severity: 'success', text: t('mailSent', { email: result.invitation.email ?? '' }) }
        : { severity: 'warning', text: t('mailNotSent') };
    });

  const createLink = () =>
    run(async () => {
      const { url } = await createInvitationLinkAction(groupId, { validityDays, multiUse });
      return {
        severity: 'success',
        text: (await copy(url)) ? t('linkCreatedCopied') : t('linkCreated'),
      };
    });

  const date = (value: number) =>
    format.dateTime(new Date(value), { dateStyle: 'medium' });

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
      <Typography variant="h6" gutterBottom>
        {t('title')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t('intro')}
      </Typography>
      {feedback && (
        <Alert severity={feedback.severity} onClose={() => setFeedback(undefined)} sx={{ mb: 2 }}>
          {feedback.text}
        </Alert>
      )}
      <Stack
        component="form"
        noValidate
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ mb: 2 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (email.trim() && !busy) void invite();
        }}
      >
        <TextField
          size="small"
          type="email"
          label={t('email')}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          sx={{ flex: { sm: '0 1 360px' } }}
        />
        <Button
          type="submit"
          variant="outlined"
          startIcon={<SendIcon />}
          disabled={busy || !email.trim()}
        >
          {t('invite')}
        </Button>
      </Stack>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ alignItems: { sm: 'center' } }}
      >
        <TextField
          select
          size="small"
          label={t('validity')}
          value={validityDays}
          onChange={(e) => setValidityDays(Number(e.target.value) as InvitationValidityDays)}
          sx={{ minWidth: 120 }}
        >
          {INVITATION_VALIDITY_DAYS.map((days) => (
            <MenuItem key={days} value={days}>
              {t('days', { count: days })}
            </MenuItem>
          ))}
        </TextField>
        <FormControlLabel
          control={
            <Checkbox checked={multiUse} onChange={(e) => setMultiUse(e.target.checked)} />
          }
          label={t('multiUse')}
        />
        <Button variant="outlined" startIcon={<LinkIcon />} disabled={busy} onClick={createLink}>
          {t('createLink')}
        </Button>
      </Stack>
      {multiUse && (
        <Typography variant="body2" color="warning.main" sx={{ mt: 1 }}>
          {t('multiUseHint')}
        </Typography>
      )}

      {invitations.map((invitation) => (
        <Box
          key={invitation.token}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            mt: 2,
            pt: 2,
            borderTop: 1,
            borderColor: 'divider',
          }}
        >
          <Box sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            <Typography component="div">
              {invitation.email ?? t(invitation.multiUse ? 'linkMulti' : 'linkSingle')}{' '}
              <Chip
                size="small"
                label={t(`status.${invitation.status}`)}
                color={invitation.status === 'active' ? 'success' : 'default'}
                variant="outlined"
              />
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('details', {
                name: invitation.createdByName,
                created: date(invitation.createdAt),
                expires: date(invitation.expiresAt),
              })}
              {invitation.multiUse && ` · ${t('accepted', { count: invitation.acceptedCount })}`}
            </Typography>
          </Box>
          {invitation.status === 'active' && (
            <Tooltip title={t('copy')}>
              <IconButton
                aria-label={t('copy')}
                onClick={async () =>
                  setFeedback(
                    (await copy(invitation.url))
                      ? { severity: 'success', text: t('copied') }
                      : { severity: 'warning', text: t('copyFailed', { url: invitation.url }) },
                  )
                }
              >
                <ContentCopyIcon />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip title={t('delete')}>
            <span>
              <IconButton
                aria-label={t('delete')}
                color="warning"
                disabled={busy}
                onClick={() => setDeleting(invitation)}
              >
                <DeleteIcon />
              </IconButton>
            </span>
          </Tooltip>
        </Box>
      ))}

      {deleting && (
        <ConfirmDialog
          title={t('deleteTitle')}
          text={t('deleteText')}
          yes={t('delete')}
          no={t('cancel')}
          onConfirm={(confirmed) => {
            const { token } = deleting;
            setDeleting(undefined);
            if (!confirmed) return;
            void run(async () => {
              await deleteInvitationAction(groupId, token);
              return undefined;
            });
          }}
        />
      )}
    </Paper>
  );
}
