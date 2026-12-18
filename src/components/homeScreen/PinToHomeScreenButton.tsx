'use client';

import AddToHomeScreenIcon from '@mui/icons-material/AddToHomeScreen';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { isPinShortcutSupported, pinShortcut } from '../../lib/nativeHomeScreen';

export interface PinToHomeScreenButtonProps {
  /** Stabile Kennung des Shortcuts, etwa `fahrtenbuch-ffnd-abc`. */
  shortcutId: string;
  label: string;
  path: string;
}

/**
 * Legt die aktuelle Seite als eigenes Symbol auf den Startbildschirm — nur in
 * der Android-App und nur, wenn der Launcher angeheftete Shortcuts annimmt.
 * Sonst rendert der Knopf nichts.
 */
export default function PinToHomeScreenButton({
  shortcutId,
  label,
  path,
}: PinToHomeScreenButtonProps) {
  const t = useTranslations('homeScreen');
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    let active = true;
    void isPinShortcutSupported().then((value) => {
      if (active) setSupported(value);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!supported) return null;

  return (
    <Tooltip title={t('pin')}>
      <IconButton
        aria-label={t('pin')}
        onClick={() => {
          pinShortcut({ id: shortcutId, label, path }).catch((error: unknown) => {
            console.warn('Shortcut konnte nicht angeheftet werden', error);
          });
        }}
      >
        <AddToHomeScreenIcon />
      </IconButton>
    </Tooltip>
  );
}
