'use client';

import FolderIcon from '@mui/icons-material/Folder';
import FolderSharedIcon from '@mui/icons-material/FolderShared';
import Alert from '@mui/material/Alert';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MuiLink from '@mui/material/Link';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { DriveFolderEntry } from '../../common/drive';
import { listArchiveDriveFolders, openArchiveDriveFolder } from './archiveActions';
import DriveShareHint from './DriveShareHint';

export interface PickedDriveFolder {
  id: string;
  name: string;
}

type Listing =
  | { key: string; entries: DriveFolderEntry[]; error?: undefined }
  | { key: string; entries?: undefined; error: string };

const OPEN_ERRORS = ['notFound', 'notAFolder', 'notInSharedDrive'] as const;

/**
 * Ordner im Shared Drive auswählen, so wie das Dienstkonto ihn sieht:
 * zuerst die Shared Drives, dann durch die Ordner hinab. Gewählt wird der
 * Ordner, in dem man gerade steht. Ein nur einzeln geteilter Ordner taucht
 * unter den Drives nicht auf; den öffnet der Picker über einen eingefügten
 * Link. Aufrufer hängen den Dialog nur ein, solange er offen ist.
 */
export default function DriveFolderPicker({
  open,
  groupId,
  onCancel,
  onSelect,
}: {
  open: boolean;
  groupId: string;
  onCancel: () => void;
  onSelect: (folder: PickedDriveFolder) => void;
}) {
  const t = useTranslations('archiv.picker');
  const [path, setPath] = useState<PickedDriveFolder[]>([]);
  const [listing, setListing] = useState<Listing | null>(null);
  const [link, setLink] = useState('');
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const current = path.at(-1);
  const key = current?.id ?? '';
  // Geladen ist nur, was zum aktuellen Ordner gehört; bis dahin dreht sich das Rad.
  const loading = listing?.key !== key;

  useEffect(() => {
    let cancelled = false;
    listArchiveDriveFolders(groupId, key || undefined)
      .then((result): Listing =>
        result.ok ? { key, entries: result.value } : { key, error: result.message },
      )
      .catch((err: unknown): Listing => ({ key, error: String(err) }))
      .then((next) => {
        if (!cancelled) setListing(next);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, key]);

  const openLink = async () => {
    setOpening(true);
    setOpenError(null);
    try {
      const result = await openArchiveDriveFolder(groupId, link);
      if (result.ok) {
        setPath([result.value]);
        setLink('');
      } else {
        const code = OPEN_ERRORS.find((c) => c === result.code);
        setOpenError(code ? t(`openError.${code}`) : result.message);
      }
    } finally {
      setOpening(false);
    }
  };

  return (
    <Dialog open={open} onClose={onCancel} fullWidth maxWidth="sm">
      <DialogTitle>{t('title')}</DialogTitle>
      <DialogContent dividers>
        <DriveShareHint groupId={groupId} />
        <Stack direction="row" spacing={1} sx={{ mb: 2, alignItems: 'start' }}>
          <TextField
            size="small"
            fullWidth
            label={t('link')}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && link.trim()) void openLink();
            }}
            error={!!openError}
            helperText={openError ?? t('linkHint')}
            slotProps={{ htmlInput: { className: 't-drive-picker-link' } }}
          />
          <Button
            variant="outlined"
            onClick={() => void openLink()}
            disabled={opening || !link.trim()}
            className="t-drive-picker-open"
            sx={{ flexShrink: 0 }}
          >
            {t('open')}
          </Button>
        </Stack>
        <Breadcrumbs sx={{ mb: 1 }} maxItems={4}>
          {path.length === 0 ? (
            <Typography>{t('root')}</Typography>
          ) : (
            <MuiLink component="button" underline="hover" onClick={() => setPath([])}>
              {t('root')}
            </MuiLink>
          )}
          {path.map((p, i) =>
            i === path.length - 1 ? (
              <Typography key={p.id}>{p.name}</Typography>
            ) : (
              <MuiLink
                key={p.id}
                component="button"
                underline="hover"
                onClick={() => setPath(path.slice(0, i + 1))}
              >
                {p.name}
              </MuiLink>
            ),
          )}
        </Breadcrumbs>
        {loading ? (
          <CircularProgress size={24} />
        ) : listing?.error ? (
          <Alert severity="error">{listing.error}</Alert>
        ) : listing?.entries?.length === 0 ? (
          <Typography color="text.secondary">
            {path.length === 0 ? t('noDrives') : t('empty')}
          </Typography>
        ) : (
          <List dense disablePadding>
            {listing?.entries?.map((entry) => (
              <ListItemButton
                key={entry.id}
                className="t-drive-picker-entry"
                onClick={() => setPath([...path, { id: entry.id, name: entry.name }])}
              >
                <ListItemIcon>
                  {entry.kind === 'drive' ? <FolderSharedIcon /> : <FolderIcon />}
                </ListItemIcon>
                <ListItemText primary={entry.name} />
              </ListItemButton>
            ))}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>{t('cancel')}</Button>
        <Button
          variant="contained"
          className="t-drive-picker-select"
          disabled={!current}
          onClick={() => current && onSelect(current)}
        >
          {current ? t('select', { name: current.name }) : t('selectNone')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
