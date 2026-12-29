'use client';

import UndoIcon from '@mui/icons-material/Undo';
import Box from '@mui/material/Box';
import Fab from '@mui/material/Fab';
import Tooltip from '@mui/material/Tooltip';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import useUndo from '../../hooks/undo/useUndo';
import type { UndoStep } from '../../hooks/undo/undoStore';
import { useHotkey } from '../hotkeys/HotkeyProvider';
import { useHotkeyLabel, withHotkey } from '../hotkeys/useHotkeyLabel';
import { useSnackbar } from '../providers/SnackbarProvider';
import { useDrawing } from './Drawing/DrawingContext';
import { useLeitungen } from './Leitungen/context';

/**
 * Takes back the user's last change to elements of the map. Rendered only in
 * edit mode, so it is absent for read-only guests and in the history. Hidden
 * while something is being drawn: the drawing toolbar has its own undo, and
 * the shortcut then belongs to it.
 */
export default function MapUndoButton() {
  const t = useTranslations('mapUndo');
  const { nextStep, undo } = useUndo();
  const showSnackbar = useSnackbar();
  const hotkeyLabel = useHotkeyLabel('map.undo');
  const { isDrawing: isSketching, undoLastStroke } = useDrawing();
  const { isDrawing: isDrawingLine } = useLeitungen();

  const describe = useCallback(
    (step: UndoStep) => {
      const [first] = step.changes;
      // A deleted layer goes by its name, its elements are part of it.
      const single = step.changes.length === 1 || first.type === 'layer';
      return t(`actions.${step.kind}`, {
        name: single
          ? first.name || t('element')
          : t('elements', { count: step.changes.length }),
      });
    },
    [t]
  );

  const handleUndo = useCallback(async () => {
    const result = await undo();
    if (!result) return;
    const action = describe(result.step);
    if (result.outcome === 'done') {
      showSnackbar(t('done', { action }), 'success');
    } else {
      showSnackbar(t(result.outcome, { action }), 'warning');
    }
  }, [undo, describe, showSnackbar, t]);

  useHotkey(
    'map.undo',
    () => {
      if (isSketching) {
        undoLastStroke();
        return;
      }
      // Not ours: leave the key to the browser.
      if (!nextStep) return false;
      void handleUndo();
    },
    !isDrawingLine
  );

  if (!nextStep || isSketching || isDrawingLine) return null;

  const title = t('tooltip', { action: describe(nextStep) });
  return (
    // Beside the search button, clear of the recording buttons on the left.
    <Box sx={{ position: 'absolute', bottom: 120, right: 64 }}>
      <Tooltip title={withHotkey(title, hotkeyLabel)}>
        <Fab
          color="default"
          aria-label={title}
          size="small"
          onClick={(event) => {
            event.preventDefault();
            void handleUndo();
          }}
        >
          <UndoIcon />
        </Fab>
      </Tooltip>
    </Box>
  );
}
