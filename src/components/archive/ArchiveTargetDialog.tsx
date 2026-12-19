'use client';

import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { parseDriveFolderId } from '../../common/drive';
import { getArchiveConfig } from './archiveActions';

/**
 * Zielordner vor dem Archivieren wählen. Vorbelegt ist der Standardordner der
 * Gruppe; bleibt er stehen, legt der Server wie gewohnt einen Jahresordner an.
 * Ein anderer Ordner (ID oder Drive-Link) nimmt den Einsatz-Ordner direkt auf.
 *
 * `onConfirm` bekommt `undefined` für den Standardordner, sonst den gewählten.
 * Aufrufer hängen den Dialog nur ein, solange er offen ist, damit er bei jedem
 * Öffnen den aktuellen Standardordner lädt.
 */
export default function ArchiveTargetDialog({
  open,
  groupId,
  count,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  groupId?: string;
  count: number;
  onCancel: () => void;
  onConfirm: (targetFolder: string | undefined) => void;
}) {
  const t = useTranslations('archiv');
  const [defaultFolder, setDefaultFolder] = useState<string | null>(null);
  const [folder, setFolder] = useState('');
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

  return (
    <Dialog open={open} onClose={onCancel} fullWidth maxWidth="sm">
      <DialogTitle>{t('target.title', { count })}</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>{t('target.hint')}</DialogContentText>
        {loading ? (
          <CircularProgress size={24} />
        ) : (
          <TextField
            autoFocus
            fullWidth
            size="small"
            label={t('target.folder')}
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            helperText={
              isDefault
                ? t('target.isDefault')
                : defaultFolder
                  ? t('target.custom')
                  : t('target.noDefault')
            }
            slotProps={{ htmlInput: { className: 't-archive-target-folder' } }}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>{t('cancel')}</Button>
        <Button
          variant="contained"
          className="t-archive-target-confirm"
          disabled={loading || !chosen}
          onClick={() => onConfirm(isDefault ? undefined : chosen)}
        >
          {t('archive')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
