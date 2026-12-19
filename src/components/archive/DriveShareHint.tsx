'use client';

import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { getArchiveServiceAccount } from './archiveActions';

/**
 * Hinweis, mit welchem Dienstkonto ein Ordner geteilt sein muss. Ohne diese
 * Freigabe sieht der Drive-Picker den Ordner nicht, und das Archiv kann nicht
 * hineinschreiben. Ohne ermittelbare Adresse bleibt der Hinweis weg.
 */
export default function DriveShareHint({ groupId }: { groupId: string }) {
  const t = useTranslations('archiv.shareHint');
  const [email, setEmail] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getArchiveServiceAccount(groupId)
      .then((result) => (result.ok ? result.value : null))
      .catch(() => null)
      .then((value) => {
        if (!cancelled) setEmail(value);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  if (!email) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Alert severity="info" className="t-drive-share-hint" sx={{ mb: 2 }}>
      {t('text')}
      <Box
        component="span"
        sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5, flexWrap: 'wrap' }}
      >
        <Box component="code" sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>
          {email}
        </Box>
        <Tooltip title={copied ? t('copied') : t('copy')} onClose={() => setCopied(false)}>
          <IconButton size="small" onClick={() => void copy()} aria-label={t('copy')}>
            <ContentCopyIcon fontSize="inherit" />
          </IconButton>
        </Tooltip>
      </Box>
    </Alert>
  );
}
