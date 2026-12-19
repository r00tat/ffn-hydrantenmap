'use client';

import AddIcon from '@mui/icons-material/Add';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import Alert from '@mui/material/Alert';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import IconButton from '@mui/material/IconButton';
import MuiLink from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  createMonitorLink,
  deleteMonitorLink,
  listMonitorLinks,
  MonitorLinkListEntry,
  updateMonitorLink,
} from '../../app/actions/monitorLinks';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { useCan } from '../../hooks/usePermissions';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import MonitorGroupSwitcher from './MonitorGroupSwitcher';
import { useSnackbar } from '../providers/SnackbarProvider';
import type { MonitorLinkDialogValue } from './MonitorLinkDialog';

// Der Dialog liest die Kartennamen aus tiles.ts, das Leaflet lädt.
const MonitorLinkDialog = dynamic(() => import('./MonitorLinkDialog'), {
  ssr: false,
});

type Editing = { mode: 'new' } | { mode: 'edit'; link: MonitorLinkListEntry };

export default function MonitorLinksAdmin({ groupId }: { groupId: string }) {
  const t = useTranslations('monitorAdmin');
  const tGroups = useTranslations('groups');
  const format = useFormatter();
  // Mit festem Bezugspunkt, sonst warnt next-intl (ENVIRONMENT_FALLBACK);
  // minütlich, damit „vor x Minuten" mitläuft.
  const now = useNow({ updateInterval: 60 * 1000 });
  const canManage = useCan(groupId, 'gruppe.manage');
  const { myGroups } = useFirebaseLogin();
  const showSnackbar = useSnackbar();
  const [links, setLinks] = useState<MonitorLinkListEntry[] | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [editing, setEditing] = useState<Editing | undefined>();
  const [deleting, setDeleting] = useState<MonitorLinkListEntry | undefined>();

  const groupName = myGroups.find((g) => g.id === groupId)?.name ?? groupId;

  const fail = useCallback(
    (err: unknown) =>
      setError(
        t('errors.generic', {
          message: err instanceof Error ? err.message : String(err),
        }),
      ),
    [t],
  );

  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    listMonitorLinks(groupId)
      .then((result) => {
        if (!cancelled) setLinks(result);
      })
      .catch((err) => {
        if (!cancelled) fail(err);
      });
    return () => {
      cancelled = true;
    };
  }, [canManage, groupId, fail]);

  const replaceLink = (updated: MonitorLinkListEntry) =>
    setLinks((prev) =>
      prev?.map((link) => (link.token === updated.token ? updated : link)),
    );

  const handleSave = async (value: MonitorLinkDialogValue) => {
    try {
      setError(undefined);
      if (editing?.mode === 'edit') {
        replaceLink(await updateMonitorLink(editing.link.token, value));
      } else {
        const created = await createMonitorLink(groupId, value);
        setLinks((prev) => [created, ...(prev ?? [])]);
      }
      setEditing(undefined);
    } catch (err) {
      fail(err);
    }
  };

  const handleToggle = async (link: MonitorLinkListEntry, active: boolean) => {
    try {
      replaceLink(await updateMonitorLink(link.token, { disabled: !active }));
    } catch (err) {
      fail(err);
    }
  };

  const handleDelete = async (confirmed: boolean) => {
    const link = deleting;
    setDeleting(undefined);
    if (!confirmed || !link) return;
    try {
      await deleteMonitorLink(link.token);
      setLinks((prev) => prev?.filter((l) => l.token !== link.token));
    } catch (err) {
      fail(err);
    }
  };

  const copy = async (link: MonitorLinkListEntry) => {
    await navigator.clipboard.writeText(link.url);
    showSnackbar(t('copied'), 'success');
  };

  const breadcrumbs = (
    <Breadcrumbs sx={{ mb: 2 }} aria-label={tGroups('breadcrumbs')}>
      <Typography color="text.secondary">{tGroups('title')}</Typography>
      <MuiLink
        component={Link}
        href={`/groups/${encodeURIComponent(groupId)}`}
        underline="hover"
      >
        {groupName}
      </MuiLink>
      <Typography>{t('title')}</Typography>
    </Breadcrumbs>
  );

  if (!canManage) {
    return (
      <Container maxWidth="xl" sx={{ py: 3 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 1 }}>
          <Typography variant="h4" sx={{ flex: 1 }}>
            {t('title')}
          </Typography>
          <MonitorGroupSwitcher groupId={groupId} />
        </Stack>
        <Typography color="text.secondary">{t('noAccess')}</Typography>
      </Container>
    );
  }

  return (
    <Container maxWidth="xl" sx={{ py: 3 }}>
      {breadcrumbs}
      <Stack
        direction="row"
        spacing={2}
        sx={{ alignItems: 'center', mb: 1, flexWrap: 'wrap', rowGap: 1 }}
      >
        <Typography variant="h4" sx={{ flex: 1 }}>
          {t('title')}
        </Typography>
        <MonitorGroupSwitcher groupId={groupId} />
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setEditing({ mode: 'new' })}
        >
          {t('add')}
        </Button>
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 1 }}>
        {t('intro', { group: groupName })}
      </Typography>
      <Alert severity="info" sx={{ mb: 2 }}>
        {t('embedHint')}
      </Alert>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(undefined)}>
          {error}
        </Alert>
      )}

      {links === undefined ? (
        <CircularProgress />
      ) : links.length === 0 ? (
        <Typography color="text.secondary">{t('empty')}</Typography>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('cols.name')}</TableCell>
                <TableCell>{t('cols.view')}</TableCell>
                <TableCell>{t('cols.lastSeen')}</TableCell>
                <TableCell>{t('cols.active')}</TableCell>
                <TableCell align="right">{t('cols.actions')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {links.map((link) => (
                <TableRow key={link.token}>
                  <TableCell>{link.name}</TableCell>
                  <TableCell>{t(`views.${link.config.view}`)}</TableCell>
                  <TableCell>
                    {link.lastSeenAt
                      ? format.relativeTime(new Date(link.lastSeenAt), now)
                      : t('never')}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={!link.disabled}
                      onChange={(e) => void handleToggle(link, e.target.checked)}
                      slotProps={{ input: { 'aria-label': t('cols.active') } }}
                    />
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Tooltip title={t('copy')}>
                      <IconButton onClick={() => void copy(link)}>
                        <ContentCopyIcon />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={t('open')}>
                      <IconButton
                        component="a"
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <OpenInNewIcon />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={t('edit')}>
                      <IconButton onClick={() => setEditing({ mode: 'edit', link })}>
                        <EditIcon />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={t('delete')}>
                      <IconButton color="error" onClick={() => setDeleting(link)}>
                        <DeleteIcon />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {editing && (
        <MonitorLinkDialog
          initial={
            editing.mode === 'edit'
              ? { name: editing.link.name, config: editing.link.config }
              : undefined
          }
          onClose={() => setEditing(undefined)}
          onSave={handleSave}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t('deleteTitle', { name: deleting.name })}
          text={t('deleteText')}
          yes={t('delete')}
          no={t('cancel')}
          onConfirm={(confirmed) => void handleDelete(confirmed)}
        />
      )}
    </Container>
  );
}
