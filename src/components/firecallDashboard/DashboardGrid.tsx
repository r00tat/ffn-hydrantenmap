'use client';

import Box from '@mui/material/Box';
import type { ReactNode } from 'react';

/** Four columns, two on phones; small widgets fill the gaps next to larger ones. */
export default function DashboardGrid({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
        gridAutoRows: 'minmax(124px, auto)',
        gridAutoFlow: 'dense',
        gap: 1.5,
      }}
    >
      {children}
    </Box>
  );
}
