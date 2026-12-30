'use client';

import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import type { FirecallDriveState } from '../../common/drive';
import type { WidgetSize } from '../../common/firecallDashboard';
import useOnline from '../../hooks/useOnline';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import DriveFileUploader from './DriveFileUploader';
import { getFirecallDriveState } from './driveFileActions';

interface DriveStateResult {
  state?: FirecallDriveState;
  error?: string;
}

/**
 * Laden ohne Zustand: so kann sowohl der erste Effekt als auch das Neuladen
 * nach einem Upload dieselbe Abfrage benutzen, ohne dass in einem Effekt
 * synchron `setState` gerufen wird (`react-hooks/set-state-in-effect`).
 */
async function loadDriveState(firecallId: string): Promise<DriveStateResult> {
  try {
    return { state: await getFirecallDriveState(firecallId) };
  } catch (err) {
    console.error('could not load drive state', err);
    return { error: (err as Error).message };
  }
}

const RECENT_FILES = 6;

/**
 * Second place next to the attachments: files go to the Google Drive of the
 * fire department in full size. S counts, M shows the latest, L everything.
 */
export default function EinsatzDriveFotos({
  firecallId,
  size = 'L',
}: {
  firecallId: string;
  size?: WidgetSize;
}) {
  const t = useTranslations('einsatzDrive');
  const { isAdmin } = useFirebaseLogin();
  const canWrite = useFirecallWriteAccess();
  const [state, setState] = useState<FirecallDriveState>();
  const [error, setError] = useState<string>();
  // Der Zustand kommt aus einer Server Action. Offline wird er nicht geladen
  // (sie hinge nur), sondern nach dem Reconnect.
  const online = useOnline();

  const apply = useCallback(({ state, error }: DriveStateResult) => {
    setState(state);
    setError(error);
  }, []);

  const reload = useCallback(async () => {
    apply(await loadDriveState(firecallId));
  }, [apply, firecallId]);

  useEffect(() => {
    if (!online) return;
    let active = true;
    (async () => {
      const result = await loadDriveState(firecallId);
      // Ein Ergebnis für einen anderen Einsatz darf nicht mehr ankommen.
      if (active) apply(result);
    })();
    return () => {
      active = false;
    };
  }, [apply, firecallId, online]);

  if (error) {
    return <Alert severity="error">{t('loadFailed', { message: error })}</Alert>;
  }
  if (!state) {
    return online ? (
      <CircularProgress size={24} />
    ) : (
      <Typography variant="body2" color="text.secondary">
        {t('offline')}
      </Typography>
    );
  }
  if (!state.configured) {
    return (
      <Typography variant="body2" color="text.secondary" component="div">
        {t('notConfigured')}{' '}
        {isAdmin && <Link href="/admin/drive">{t('notConfiguredLink')}</Link>}
      </Typography>
    );
  }

  const files =
    size === 'L'
      ? state.files
      : [...state.files]
          .sort((a, b) => (b.createdTime ?? '').localeCompare(a.createdTime ?? ''))
          .slice(0, RECENT_FILES);

  return (
    <>
      {size === 'L' && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t('explanation', { folder: state.folderName })}
        </Typography>
      )}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        {size === 'S' && (
          <Typography component="div" sx={{ fontSize: '1.6rem', fontWeight: 700 }}>
            {state.files.length}
          </Typography>
        )}
        {canWrite && <DriveFileUploader firecallId={firecallId} onUploadComplete={reload} />}
        {size !== 'S' && state.folderUrl && (
          <Button
            startIcon={<FolderOpenIcon />}
            href={state.folderUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('openFolder', { count: state.files.length })}
          </Button>
        )}
      </Box>
      {size !== 'S' &&
        (files.length === 0 ? (
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t('noFiles')}
          </Typography>
        ) : (
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns:
            size === 'L'
              ? {
                  xs: 'repeat(2, 1fr)',
                  sm: 'repeat(3, 1fr)',
                  md: 'repeat(4, 1fr)',
                  lg: 'repeat(6, 1fr)',
                }
              : 'repeat(3, minmax(0, 1fr))',
          gap: size === 'L' ? 2 : 1,
          mt: 2,
        }}
      >
        {files.map((file) => (
          <Link
            key={file.id}
            href={file.webViewLink ?? '#'}
            target="_blank"
            rel="noopener noreferrer"
            underline="hover"
            sx={{ textAlign: 'center' }}
          >
            {file.mimeType.startsWith('image/') ||
            file.mimeType.startsWith('video/') ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/einsatz/${firecallId}/drive/${file.id}/thumbnail`}
                alt={file.name}
                loading="lazy"
                style={{
                  maxWidth: '100%',
                  maxHeight: size === 'L' ? 160 : 88,
                  width: 'auto',
                  height: 'auto',
                }}
              />
            ) : null}
            <Typography variant="caption" component="div" noWrap>
              {file.name}
            </Typography>
          </Link>
        ))}
      </Box>
        ))}
    </>
  );
}
