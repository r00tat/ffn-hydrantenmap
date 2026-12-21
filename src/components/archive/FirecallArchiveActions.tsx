'use client';

import ArchiveIcon from '@mui/icons-material/Archive';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Snackbar from '@mui/material/Snackbar';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useCan } from '../../hooks/usePermissions';
import type { Firecall } from '../firebase/firestore';
import ArchiveTargetDialog from './ArchiveTargetDialog';
import {
  archiveFirecallToDrive,
  deleteArchivedFirecallAction,
  setFirecallReadOnly,
  type ArchiveActionResult,
} from './archiveActions';

/**
 * Archiv-Aktionen in der Einsatzliste: „nur lesen", ins Drive archivieren,
 * nach geprüfter Archivierung löschen. Sichtbar nur mit `gruppe.manage` in
 * der Gruppe des Einsatzes; entscheiden tun die Server Actions selbst.
 * Hintergrund: docs/einsatz-archiv.md.
 */

type Step = 'readOnly' | 'writable' | 'archive' | 'delete';

async function runStep(
  step: Step,
  firecallId: string,
  // Passed on unchanged, so the single-firecall call keeps its two arguments.
  ...folders: [targetFolder?: string, fallbackFolder?: string]
): Promise<ArchiveActionResult<unknown>> {
  switch (step) {
    case 'readOnly':
      return setFirecallReadOnly(firecallId, true);
    case 'writable':
      return setFirecallReadOnly(firecallId, false);
    case 'archive':
      return archiveFirecallToDrive(firecallId, ...folders);
    case 'delete':
      return deleteArchivedFirecallAction(firecallId);
  }
}

function warningsOf(result: ArchiveActionResult<unknown>): string[] {
  if (!result.ok || !result.value || typeof result.value !== 'object') return [];
  const warnings = (result.value as { warnings?: unknown }).warnings;
  return Array.isArray(warnings) ? warnings.map(String) : [];
}

const isArchived = (einsatz: Firecall) => einsatz.archive?.status === 'archived';

export function FirecallArchiveRowActions({ einsatz }: { einsatz: Firecall }) {
  const t = useTranslations('archiv');
  const canManage = useCan(einsatz.group, 'gruppe.manage');
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [confirm, setConfirm] = useState<Step | null>(null);
  const [busy, setBusy] = useState<Step | null>(null);
  const [choosingTarget, setChoosingTarget] = useState(false);
  const [message, setMessage] = useState<{
    severity: 'success' | 'warning' | 'error';
    text: string;
    details?: string[];
  } | null>(null);

  if (!canManage || !einsatz.id) return null;
  const firecallId = einsatz.id;
  const readOnly = einsatz.readOnly === true;
  const archived = isArchived(einsatz);

  const run = async (step: Step, targetFolder?: string) => {
    setAnchor(null);
    setConfirm(null);
    setChoosingTarget(false);
    setBusy(step);
    try {
      const result = await runStep(step, firecallId, targetFolder);
      if (result.ok) {
        const warnings = warningsOf(result);
        setMessage({
          severity: warnings.length > 0 ? 'warning' : 'success',
          text: t(`done.${step}`),
          details: warnings,
        });
      } else {
        setMessage({ severity: 'error', text: t('failed'), details: [result.message] });
      }
    } catch (err) {
      setMessage({
        severity: 'error',
        text: t('failed'),
        details: [err instanceof Error ? err.message : String(err)],
      });
    } finally {
      setBusy(null);
    }
  };

  // Schritte mit Folgen fragen nach: Freigeben macht die Archivierung
  // ungültig, Löschen ist endgültig. Archivieren selbst ändert nichts am
  // Einsatz; vorher wird nur der Zielordner gewählt.
  const request = (step: Step) => {
    if (step === 'delete' || (step === 'writable' && archived)) {
      setAnchor(null);
      setConfirm(step);
    } else if (step === 'archive') {
      setAnchor(null);
      setChoosingTarget(true);
    } else {
      void run(step);
    }
  };

  return (
    <>
      <Tooltip title={t('menuTooltip')}>
        <span>
          <IconButton
            size="small"
            className="t-einsatz-archive-menu"
            aria-label={t('menuTooltip')}
            disabled={busy !== null}
            onClick={(e) => setAnchor(e.currentTarget)}
          >
            <ArchiveIcon />
          </IconButton>
        </span>
      </Tooltip>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        {!readOnly && (
          <MenuItem className="t-archive-set-readonly" onClick={() => request('readOnly')}>
            {t('setReadOnly')}
          </MenuItem>
        )}
        {readOnly && (
          <MenuItem className="t-archive-to-drive" onClick={() => request('archive')}>
            {archived ? t('archiveAgain') : t('archive')}
          </MenuItem>
        )}
        {archived && einsatz.archive?.folderUrl && (
          <MenuItem
            component="a"
            href={einsatz.archive.folderUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setAnchor(null)}
          >
            {t('openFolder')}
          </MenuItem>
        )}
        {readOnly && archived && (
          <MenuItem
            className="t-archive-delete"
            onClick={() => request('delete')}
            sx={{ color: 'error.main' }}
          >
            {t('delete')}
          </MenuItem>
        )}
        {readOnly && (
          <MenuItem className="t-archive-set-writable" onClick={() => request('writable')}>
            {t('setWritable')}
          </MenuItem>
        )}
      </Menu>

      {choosingTarget && (
        <ArchiveTargetDialog
          open
          groupId={einsatz.group}
          count={1}
          onCancel={() => setChoosingTarget(false)}
          onConfirm={(target) => void run('archive', target)}
        />
      )}

      <Dialog open={confirm !== null} onClose={() => setConfirm(null)}>
        <DialogTitle>
          {confirm === 'delete' ? t('deleteTitle', { name: einsatz.name }) : t('writableTitle')}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {confirm === 'delete' ? t('deleteConfirm') : t('writableConfirm')}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(null)}>{t('cancel')}</Button>
          <Button
            color={confirm === 'delete' ? 'error' : 'primary'}
            className="t-archive-confirm"
            onClick={() => confirm && void run(confirm)}
          >
            {confirm === 'delete' ? t('deleteButton') : t('setWritable')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Archivieren dauert je nach Umfang Minuten; der Dialog hält fest,
          dass noch etwas läuft, und lässt sich nicht wegklicken. */}
      <Dialog open={busy === 'archive' || busy === 'delete'}>
        <DialogTitle>{busy ? t(`running.${busy}`) : ''}</DialogTitle>
        <DialogContent sx={{ minWidth: 320 }}>
          <DialogContentText sx={{ mb: 2 }}>{einsatz.name}</DialogContentText>
          <LinearProgress />
        </DialogContent>
      </Dialog>

      <Snackbar
        open={message !== null}
        autoHideDuration={message?.severity === 'success' ? 6000 : null}
        onClose={() => setMessage(null)}
      >
        <Alert
          severity={message?.severity ?? 'info'}
          onClose={() => setMessage(null)}
          sx={{ maxWidth: 600 }}
        >
          {message?.text}
          {message?.details && message.details.length > 0 && (
            <Box component="ul" sx={{ m: 0, pl: 2 }}>
              {message.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </Box>
          )}
        </Alert>
      </Snackbar>
    </>
  );
}

interface BulkEntry {
  id: string;
  name: string;
  state: 'pending' | 'running' | 'ok' | 'skipped' | 'error';
  details: string[];
}

type BulkMode = 'readOnly' | 'archive' | 'delete';

/**
 * Sammelaktionen für die ausgewählten Einsätze. Die Einsatzliste bietet die
 * Auswahl nur für Einsätze an, die der Benutzer verwalten darf. Die Einsätze
 * laufen nacheinander: Archivieren ist speicher- und zeitintensiv, und ein
 * Fehler bei einem Einsatz hält die übrigen nicht auf.
 */
export function FirecallArchiveBulkActions({
  firecalls,
  onDone,
}: {
  firecalls: Firecall[];
  onDone: () => void;
}) {
  const t = useTranslations('archiv');
  const [mode, setMode] = useState<BulkMode | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [choosingTarget, setChoosingTarget] = useState(false);
  const [entries, setEntries] = useState<BulkEntry[]>([]);
  const [running, setRunning] = useState(false);

  const withId = firecalls.filter((f): f is Firecall & { id: string } => !!f.id);
  if (withId.length === 0) return null;

  const update = (id: string, patch: Partial<BulkEntry>) =>
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  const start = async (next: BulkMode, targetFolder?: string, fallbackFolder?: string) => {
    setConfirmDelete(false);
    setChoosingTarget(false);
    setMode(next);
    setRunning(true);
    const list = [...withId];
    setEntries(
      list.map((f) => ({ id: f.id, name: f.name ?? f.id, state: 'pending', details: [] })),
    );
    for (const f of list) {
      update(f.id, { state: 'running' });
      try {
        // Archivieren setzt fehlendes „nur lesen" vorher selbst, damit die
        // Sammelaktion in einem Durchgang vom offenen zum archivierten
        // Einsatz führt. Löschen nimmt nur geprüft archivierte Einsätze.
        if (next === 'delete' && !(f.readOnly && isArchived(f))) {
          update(f.id, { state: 'skipped', details: [t('bulk.notArchived')] });
          continue;
        }
        if (next === 'readOnly' && f.readOnly) {
          update(f.id, { state: 'skipped', details: [t('bulk.alreadyReadOnly')] });
          continue;
        }
        if (next === 'archive' && !f.readOnly) {
          const ro = await setFirecallReadOnly(f.id, true);
          if (!ro.ok) {
            update(f.id, { state: 'error', details: [ro.message] });
            continue;
          }
        }
        const result =
          next === 'archive'
            ? await runStep(next, f.id, targetFolder, fallbackFolder)
            : await runStep(next, f.id);
        if (result.ok) {
          update(f.id, { state: 'ok', details: warningsOf(result) });
        } else {
          update(f.id, { state: 'error', details: [result.message] });
        }
      } catch (err) {
        update(f.id, {
          state: 'error',
          details: [err instanceof Error ? err.message : String(err)],
        });
      }
    }
    setRunning(false);
  };

  const close = () => {
    if (running) return;
    setMode(null);
    setEntries([]);
    onDone();
  };

  const icon = (state: BulkEntry['state']) => {
    switch (state) {
      case 'ok':
        return <CheckCircleIcon color="success" />;
      case 'error':
        return <ErrorIcon color="error" />;
      case 'skipped':
        return <ErrorIcon color="disabled" />;
      default:
        return <HourglassEmptyIcon color="disabled" />;
    }
  };

  return (
    <>
      <Button size="small" className="t-bulk-readonly" onClick={() => void start('readOnly')}>
        {t('bulk.readOnly')}
      </Button>
      <Button size="small" className="t-bulk-archive" onClick={() => setChoosingTarget(true)}>
        {t('bulk.archive')}
      </Button>
      <Button
        size="small"
        color="error"
        className="t-bulk-delete"
        onClick={() => setConfirmDelete(true)}
      >
        {t('bulk.delete')}
      </Button>

      {/* Ohne eigene Wahl nimmt jeder Einsatz den Standardordner seiner
          Gruppe; vorbelegt ist der der ersten Gruppe. Hat eine Gruppe
          keinen, gilt der angezeigte Ordner (mit Jahresordner). */}
      {choosingTarget && (
        <ArchiveTargetDialog
          open
          groupId={withId[0].group}
          count={withId.length}
          bulk
          onCancel={() => setChoosingTarget(false)}
          onConfirm={(target, shown) =>
            void start('archive', target, target ? undefined : shown || undefined)
          }
        />
      )}

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <DialogTitle>{t('bulk.deleteTitle', { count: withId.length })}</DialogTitle>
        <DialogContent>
          <DialogContentText>{t('bulk.deleteConfirm')}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)}>{t('cancel')}</Button>
          <Button
            color="error"
            className="t-bulk-delete-confirm"
            onClick={() => void start('delete')}
          >
            {t('deleteButton')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={mode !== null} onClose={close} fullWidth maxWidth="sm">
        <DialogTitle>{mode ? t(`bulk.title.${mode}`) : ''}</DialogTitle>
        <DialogContent>
          {running && <LinearProgress sx={{ mb: 1 }} />}
          <List dense className="t-bulk-results">
            {entries.map((e) => (
              <ListItem key={e.id} alignItems="flex-start">
                <ListItemIcon sx={{ minWidth: 36 }}>{icon(e.state)}</ListItemIcon>
                <ListItemText
                  primary={e.name}
                  secondary={
                    e.details.length > 0 ? (
                      <Box component="span" sx={{ whiteSpace: 'pre-line' }}>
                        {e.details.join('\n')}
                      </Box>
                    ) : (
                      t(`bulk.state.${e.state}`)
                    )
                  }
                />
              </ListItem>
            ))}
          </List>
        </DialogContent>
        <DialogActions>
          <Button onClick={close} disabled={running}>
            {t('close')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
