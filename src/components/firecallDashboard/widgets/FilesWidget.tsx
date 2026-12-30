'use client';

import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { arrayRemove, arrayUnion, doc } from 'firebase/firestore';
import type { StorageReference } from 'firebase/storage';
import { useTranslations } from 'next-intl';
import { setDocLocal } from '../../../lib/firestoreClient';
import EinsatzDriveFotos from '../../drive/EinsatzDriveFotos';
import { firestore } from '../../firebase/firebase';
import { FIRECALL_COLLECTION_ID } from '../../firebase/firestore';
import AttachmentGallery from '../../inputs/AttachmentGallery';
import DownloadAllButton from '../../inputs/DownloadAllButton';
import FileUploader from '../../inputs/FileUploader';
import { useDashboard, type WidgetProps } from '../dashboardContext';
import { Metric, WidgetEmpty } from '../widgetUi';

const TILES_M = 6;

/**
 * Attachments, and expanded also the photos in the Drive: two places for the
 * same thing, side by side the difference is visible while uploading. The
 * Drive is only asked when expanded, that is a call to the server.
 */
export default function FilesWidget({ size }: WidgetProps) {
  const t = useTranslations('einsatzDetails');
  const { firecall, canWrite } = useDashboard();
  const attachments = firecall.attachments ?? [];
  const ref = () => doc(firestore, FIRECALL_COLLECTION_ID, firecall.id);

  const handleUploaded = (refs: StorageReference[]) => {
    // All failed or cancelled; `arrayUnion()` throws without arguments.
    if (refs.length === 0) return;
    setDocLocal(
      ref(),
      { attachments: arrayUnion(...refs.map((r) => r.toString())) },
      { merge: true },
    );
  };
  const handleDelete = (url: string) =>
    setDocLocal(ref(), { attachments: arrayRemove(url) }, { merge: true });

  const uploader = canWrite && (
    <FileUploader
      onFileUploadComplete={handleUploaded}
      offlineTarget={{
        docPath: `${FIRECALL_COLLECTION_ID}/${firecall.id}`,
        field: 'attachments',
      }}
    />
  );

  if (size === 'S') {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Metric value={attachments.length} label={t('attachments')} />
        {uploader}
      </Box>
    );
  }

  const shown = size === 'M' ? attachments.slice(-TILES_M).reverse() : attachments;
  return (
    <>
      {size === 'L' && (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Typography variant="h6">{t('attachments')}</Typography>
            {attachments.length > 0 && (
              <Box sx={{ ml: 'auto' }}>
                <DownloadAllButton urls={attachments} />
              </Box>
            )}
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {t('attachmentsExplanation')}
          </Typography>
        </>
      )}
      {uploader}
      <Box sx={{ mt: 1 }}>
        {shown.length > 0 ? (
          <AttachmentGallery
            urls={shown}
            edit={canWrite && size === 'L'}
            onDelete={handleDelete}
            tileSize={size === 'L' ? 140 : 88}
          />
        ) : (
          <WidgetEmpty>{t('noAttachments')}</WidgetEmpty>
        )}
      </Box>
      {size === 'L' && <EinsatzDriveFotos firecallId={firecall.id} />}
    </>
  );
}
