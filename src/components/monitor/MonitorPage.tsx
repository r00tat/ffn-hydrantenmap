'use client';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import CssBaseline from '@mui/material/CssBaseline';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import {
  monitorPaletteMode,
  type MonitorDisplayConfig,
} from '../../common/monitorLink';
import { useFirecall } from '../../hooks/useFirecall';
import MonitorDetails from './MonitorDetails';
import MonitorFirecallProvider from './MonitorFirecallProvider';
import useMonitorSession from './useMonitorSession';

// Leaflet greift beim Import auf `window` zu.
const MonitorMap = dynamic(() => import('./MonitorMap'), { ssr: false });

function monitorTheme(display: MonitorDisplayConfig, prefersDark: boolean) {
  return createTheme({
    palette: { mode: monitorPaletteMode(display.theme, prefersDark) },
    typography: { fontSize: 14 * display.fontScale },
  });
}

function Clock() {
  const format = useFormatter();
  const now = useNow({ updateInterval: 15 * 1000 });
  return (
    <Typography variant="h5" sx={{ fontVariantNumeric: 'tabular-nums' }}>
      {format.dateTime(now, { hour: '2-digit', minute: '2-digit' })}
    </Typography>
  );
}

function MonitorHeader({ name, preview }: { name: string; preview: boolean }) {
  const t = useTranslations('monitor');
  const firecall = useFirecall();
  const hasFirecall = firecall.id !== 'unknown';
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        px: 2,
        py: 1,
        bgcolor: hasFirecall ? 'error.main' : 'background.paper',
        color: hasFirecall ? 'error.contrastText' : 'text.primary',
      }}
    >
      <Typography variant="h5" sx={{ fontWeight: 700, flex: 1 }} noWrap>
        {hasFirecall ? firecall.name : t('noFirecall')}
      </Typography>
      {preview && (
        <Typography variant="body2" sx={{ opacity: 0.8 }}>
          {t('previewHint', { name })}
        </Typography>
      )}
      <Clock />
    </Box>
  );
}

function IdleDetails() {
  const t = useTranslations('monitor');
  return (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Typography variant="h3" color="text.secondary">
        {t('noFirecall')}
      </Typography>
    </Box>
  );
}

export default function MonitorPage({ token }: { token: string }) {
  const t = useTranslations('monitor');
  const { session, mode, failure, ready } = useMonitorSession(token);
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme = useMemo(
    () =>
      session
        ? monitorTheme(session.config.display, prefersDark)
        : createTheme(),
    [session, prefersDark],
  );

  let content: React.ReactNode;
  if (failure && !session) {
    content = (
      <Alert severity={failure === 'error' ? 'warning' : 'error'} sx={{ m: 2 }}>
        {t(`failure.${failure}`)}
      </Alert>
    );
  } else if (mode === 'foreign') {
    content = (
      <Alert severity="warning" sx={{ m: 2 }}>
        {t('foreign')}
      </Alert>
    );
  } else if (!session || !ready) {
    content = (
      <Box sx={{ p: 4, display: 'flex', gap: 2, alignItems: 'center' }}>
        <CircularProgress />
        <Typography>{t('loading')}</Typography>
      </Box>
    );
  } else {
    const { config } = session;
    content = (
      // `key`: Beim Wechsel des Einsatzes beginnen Listener und Ausschnitt
      // frisch — die alten liefen sonst gegen einen Claim, der nicht mehr gilt.
      <MonitorFirecallProvider
        key={session.firecallId ?? 'none'}
        firecallId={session.firecallId}
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <MonitorHeader name={session.name} preview={mode === 'preview'} />
          {failure && (
            <Alert severity="warning" sx={{ borderRadius: 0 }}>
              {t(`failure.${failure}`)}
            </Alert>
          )}
          <Box sx={{ flex: 1, minHeight: 0 }}>
            {config.view === 'map' ? (
              <MonitorMap token={token} config={config.map} home={session.home} />
            ) : session.firecallId ? (
              <MonitorDetails config={config.details} />
            ) : (
              <IdleDetails />
            )}
          </Box>
        </Box>
      </MonitorFirecallProvider>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline enableColorScheme />
      <Box
        sx={{
          position: 'fixed',
          inset: 0,
          bgcolor: 'background.default',
          color: 'text.primary',
          overflow: 'hidden',
        }}
      >
        {content}
      </Box>
    </ThemeProvider>
  );
}
