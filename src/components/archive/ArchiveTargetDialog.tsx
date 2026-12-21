'use client';

import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { parseDriveFolderId } from '../../common/drive';
import { getArchiveConfig } from './archiveActions';
import DriveFolderPicker from './DriveFolderPicker';
import useDriveFolderName, { folderErrorText } from './useDriveFolderName';

/**
 * Zielordner vor dem Archivieren wählen. Vorbelegt ist der Standardordner der
 * Gruppe; bleibt er stehen, legt der Server wie gewohnt einen Jahresordner an.
 * Ein anderer Ordner (ID oder Drive-Link) nimmt den Einsatz-Ordner direkt auf.
 *
 * `onConfirm` bekommt `undefined` für den Standardordner, sonst den gewählten;
 * als zweites Argument immer den angezeigten Ordner. Die Sammelaktion reicht
 * ihn als Ausweichordner für Gruppen ohne eigenen Archivordner weiter.
 * Aufrufer hängen den Dialog nur ein, solange er offen ist, damit er bei jedem
 * Öffnen den aktuellen Standardordner lädt.
 */
export default function ArchiveTargetDialog({
  open,
  groupId,
  count,
  bulk = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  groupId?: string;
  count: number;
  /** Several firecalls, possibly of different groups. */
  bulk?: boolean;
  onCancel: () => void;
  onConfirm: (targetFolder: string | undefined, shownFolder: string) => void;
}) {
  const t = useTranslations('archiv');
  const [defaultFolder, setDefaultFolder] = useState<string | null>(null);
  const [folder, setFolder] = useState('');
  const [picking, setPicking] = useState(false);
  const [pickedName, setPickedName] = useState<{ id: string; name: string } | null>(null);
  // Der Dialog wird je Öffnen neu eingehängt (siehe Aufrufer); bis der
  // Standardordner da ist, steht `defaultFolder` auf null.
  const loading = !!groupId && defaultFolder === null;

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    getArchiveConfig(groupId)
      .then((result) => (result.ok ? (result.value?.archiveFolderId ?? '') : ''))
      .catch(() => '')
      .then((id) => {
        if (cancelled) return;
        setDefaultFolder(id);
        setFolder(id);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  const chosen = parseDriveFolderId(folder);
  const isDefault = !!defaultFolder && chosen === defaultFolder;
  const resolved = useDriveFolderName(groupId, folder, pickedName);
  const folderError = resolved.status === 'error';

  const helperText = (() => {
    switch (resolved.status) {
      case 'empty':
        return defaultFolder ? '' : t('target.noDefault');
      case 'loading':
        return t('folderName.loading');
      case 'error':
        return folderErrorText(t, resolved.code);
      case 'found':
        return isDefault
          ? t('folderName.default', { name: resolved.name })
          : t('folderName.found', { name: resolved.name });
    }
  })();

  return (
    <Dialog open={open} onClose={onCancel} fullWidth maxWidth="sm">
      <DialogTitle>{t('target.title', { count })}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>{t('target.hint')}</DialogContentText>
        {bulk && (
          <DialogContentText sx={{ mb: 2 }}>{t('target.bulkFallback')}</DialogContentText>
        )}
        {loading ? (
          <CircularProgress size={24} />
        ) : (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: 'start' }}>
            <TextField
              autoFocus
              fullWidth
              size="small"
              label={t('target.folder')}
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              error={folderError}
              helperText={helperText}
              slotProps={{ htmlInput: { className: 't-archive-target-folder' } }}
            />
            {groupId && (
              <Button
                variant="outlined"
                onClick={() => setPicking(true)}
                className="t-archive-target-browse"
                sx={{ flexShrink: 0 }}
              >
                {t('browse')}
              </Button>
            )}
          </Stack>
        )}
        {picking && groupId && (
          <DriveFolderPicker
            open
            groupId={groupId}
            onCancel={() => setPicking(false)}
            onSelect={(picked) => {
              setPicking(false);
              setPickedName(picked);
              setFolder(picked.id);
            }}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>{t('cancel')}</Button>
        <Button
          variant="contained"
          className="t-archive-target-confirm"
          disabled={loading || !chosen}
          onClick={() => onConfirm(isDefault ? undefined : chosen, chosen)}
        >
          {t('archive')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
