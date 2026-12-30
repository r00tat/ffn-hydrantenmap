import Stack from '@mui/material/Stack';
import { ReactNode } from 'react';

/**
 * The place for alarms at the top of every page. One stack for all of them, so
 * a gas alarm and a breathing apparatus alarm do not cover each other, and
 * above dialogs, so an open form does not hide them.
 */
export default function AlarmStack({ children }: { children: ReactNode }) {
  return (
    <Stack
      spacing={1}
      sx={{
        position: 'fixed',
        top: 64,
        left: 8,
        right: 8,
        maxWidth: 640,
        mx: 'auto',
        zIndex: 'snackbar',
        displayPrint: 'none',
        // The empty area around the alarms belongs to the page below.
        pointerEvents: 'none',
        '& > *': { pointerEvents: 'auto' },
      }}
    >
      {children}
    </Stack>
  );
}
