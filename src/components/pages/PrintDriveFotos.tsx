'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { DriveFile } from '../../common/drive';
import { getFirecallDriveState } from '../drive/driveFileActions';

const hasThumbnail = (f: DriveFile) =>
  f.mimeType.startsWith('image/') || f.mimeType.startsWith('video/');

/**
 * Die Einsatz-Fotos aus dem Google Drive als Vorschaubilder.
 *
 * Über den eigenen Thumbnail-Endpunkt: Er liegt auf derselben Origin, deshalb
 * nimmt html2canvas die Bilder ins PDF auf. Ohne `loading="lazy"` — sonst
 * fehlten beim Drucken alle Bilder, zu denen nie gescrollt wurde.
 *
 * Schlägt das Laden fehl, steht nur am Bildschirm ein Hinweis: Der Bericht soll
 * daran nicht scheitern, aber auch nicht unbemerkt ohne Fotos gedruckt werden.
 */
export default function PrintDriveFotos({ firecallId }: { firecallId?: string }) {
  const tSybos = useTranslations('sybos');
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!firecallId || firecallId === 'unknown') return;
      try {
        const state = await getFirecallDriveState(firecallId);
        if (!active) return;
        setFiles(state.files);
        setError(false);
      } catch (err) {
        console.error('could not load drive files for print', err);
        if (active) setError(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [firecallId]);

  if (error) {
    return (
      <Alert severity="warning" className="no-print" sx={{ m: 2 }}>
        {tSybos('driveFailed')}
      </Alert>
    );
  }
  if (files.length === 0) return null;

  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h4" className="print-section">
        {tSybos('fotos')}
      </Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1 }}>
        {files.filter(hasThumbnail).map((file) => (
          <Box key={file.id} sx={{ breakInside: 'avoid', textAlign: 'center', minWidth: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/einsatz/${firecallId}/drive/${file.id}/thumbnail`}
              alt={file.name}
              style={{ maxWidth: '100%', maxHeight: 220, height: 'auto', width: 'auto' }}
            />
            <Typography variant="caption" component="div" noWrap>
              {file.name}
            </Typography>
          </Box>
        ))}
      </Box>
      {files
        .filter((f) => !hasThumbnail(f))
        .map((file) => (
          <Typography key={file.id} variant="body2">
            {file.name}
          </Typography>
        ))}
    </Box>
  );
}
