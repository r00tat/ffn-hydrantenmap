'use client';

import Alert from '@mui/material/Alert';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import MuiLink from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { parseDriveFolderId } from '../../common/drive';
import type { FirecallArchiveRecord } from '../../common/firecallArchive';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import { useCan } from '../../hooks/usePermissions';
import MonitorGroupSwitcher from '../monitor/MonitorGroupSwitcher';
import { getArchiveConfig, listArchiveRecords, saveArchiveConfig } from './archiveActions';
import DriveFolderPicker from './DriveFolderPicker';
import DriveShareHint from './DriveShareHint';
import useDriveFolderName, { folderErrorText } from './useDriveFolderName';

function formatDate(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('de-AT');
}

/**
 * Archivordner der Gruppe im Shared Drive und die Liste der archivierten
 * Einsätze (auch der danach gelöschten — der Vermerk ist dann der einzige
 * Hinweis in der App, wo der Einsatz liegt). Nur mit `gruppe.manage`.
 */
export default function GroupArchiveAdmin({ groupId }: { groupId: string }) {
  const t = useTranslations('archiv');
  const tGroups = useTranslations('groups');
  const canManage = useCan(groupId, 'gruppe.manage');
  const { myGroups } = useFirebaseLogin();
  const groupName = myGroups.find((g) => g.id === groupId)?.name ?? groupId;

  const [folder, setFolder] = useState('');
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [status, setStatus] = useState<{ severity: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [records, setRecords] = useState<FirecallArchiveRecord[] | null>(null);
  const resolved = useDriveFolderName(canManage ? groupId : undefined, folder, picked);

  const load = useCallback(async () => {
    const [config, list] = await Promise.all([
      getArchiveConfig(groupId),
      listArchiveRecords(groupId),
    ]);
    if (config.ok) setFolder(config.value?.archiveFolderId ?? '');
    else setStatus({ severity: 'error', text: config.message });
    setRecords(list.ok ? list.value : []);
  }, [groupId]);

  useEffect(() => {
    if (!canManage) return;
    void load();
  }, [canManage, load]);

  const save = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const id = parseDriveFolderId(folder);
      const result = await saveArchiveConfig(groupId, id);
      if (!result.ok) {
        setStatus({ severity: 'error', text: result.message });
      } else if (result.value === null) {
        setFolder('');
        setStatus({ severity: 'success', text: t('config.removed') });
      } else if (!result.value.success) {
        setStatus({ severity: 'error', text: result.value.error ?? t('config.invalid') });
      } else {
        setFolder(id);
        setStatus({
          severity: 'success',
          text: t('config.saved', {
            folder: result.value.folderName ?? id,
            drive: result.value.driveName ?? '—',
          }),
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <Stack
      direction="row"
      spacing={2}
      sx={{ alignItems: 'center', mb: 2, flexWrap: 'wrap', rowGap: 1 }}
    >
      <Typography variant="h4" sx={{ flex: 1 }}>
        {t('pageTitle')}
      </Typography>
      <MonitorGroupSwitcher groupId={groupId} section="archiv" />
    </Stack>
  );

  if (!canManage) {
    return (
      <Container maxWidth="xl" sx={{ py: 3 }}>
        {header}
        <Typography color="text.secondary">{t('noAccess')}</Typography>
      </Container>
    );
  }

  return (
    <Container maxWidth="xl" sx={{ py: 3 }}>
      <Breadcrumbs sx={{ mb: 2 }} aria-label={tGroups('breadcrumbs')}>
        <Typography color="text.secondary">{tGroups('title')}</Typography>
        <MuiLink component={Link} href={`/groups/${encodeURIComponent(groupId)}`} underline="hover">
          {groupName}
        </MuiLink>
        <Typography>{t('pageTitle')}</Typography>
      </Breadcrumbs>
      {header}
      <Stack spacing={3}>
        <Paper sx={{ p: 2 }}>
          <Typography variant="h6" gutterBottom>
            {t('config.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t('config.hint')}
          </Typography>
          <DriveShareHint groupId={groupId} />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: 'start' }}>
            <TextField
              label={t('config.folder')}
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              fullWidth
              size="small"
              error={resolved.status === 'error'}
              helperText={
                resolved.status === 'loading'
                  ? t('folderName.loading')
                  : resolved.status === 'error'
                    ? folderErrorText(t, resolved.code)
                    : resolved.status === 'found'
                      ? t('folderName.found', { name: resolved.name })
                      : undefined
              }
              slotProps={{ htmlInput: { className: 't-archive-folder' } }}
            />
            <Button
              variant="outlined"
              onClick={() => setPicking(true)}
              className="t-archive-folder-browse"
              sx={{ flexShrink: 0 }}
            >
              {t('browse')}
            </Button>
            <Button
              variant="contained"
              onClick={() => void save()}
              disabled={saving}
              className="t-archive-folder-save"
              startIcon={saving ? <CircularProgress size={16} /> : undefined}
            >
              {t('config.save')}
            </Button>
          </Stack>
          {picking && (
            <DriveFolderPicker
              open
              groupId={groupId}
              onCancel={() => setPicking(false)}
              onSelect={(picked) => {
                setPicking(false);
                setPicked(picked);
                setFolder(picked.id);
                setStatus(null);
              }}
            />
          )}
          {status && (
            <Alert severity={status.severity} sx={{ mt: 2 }}>
              {status.text}
            </Alert>
          )}
        </Paper>

        <Paper sx={{ p: 2 }}>
          <Typography variant="h6" gutterBottom>
            {t('records.title')}
          </Typography>
          {records === null ? (
            <CircularProgress size={24} />
          ) : records.length === 0 ? (
            <Typography color="text.secondary">{t('records.empty')}</Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t('records.name')}</TableCell>
                    <TableCell>{t('records.date')}</TableCell>
                    <TableCell>{t('records.archivedAt')}</TableCell>
                    <TableCell>{t('records.status')}</TableCell>
                    <TableCell>{t('records.folder')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {records.map((r) => (
                    <TableRow key={r.firecallId}>
                      <TableCell>{r.name}</TableCell>
                      <TableCell>{formatDate(r.date)}</TableCell>
                      <TableCell>
                        {formatDate(r.archivedAt)}
                        <Typography variant="caption" component="div" color="text.secondary">
                          {r.archivedBy}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          color={r.status === 'deleted' ? 'default' : 'success'}
                          label={t(`records.statusValue.${r.status}`)}
                        />
                        {r.warnings && r.warnings.length > 0 && (
                          <Typography variant="caption" component="div" color="warning.main">
                            {t('records.warnings', { count: r.warnings.length })}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <MuiLink href={r.folderUrl} target="_blank" rel="noopener noreferrer">
                          {t('openFolder')}
                        </MuiLink>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      </Stack>
    </Container>
  );
}
