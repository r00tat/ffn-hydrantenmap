'use client';

import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import CssBaseline from '@mui/material/CssBaseline';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useMemo } from 'react';
import { monitorPaletteMode, type MonitorDisplayConfig } from '../../common/monitorLink';
import { useFirecall } from '../../hooks/useFirecall';
import { appTheme, BRAND_ACCENT } from '../providers/theme';
import MonitorDetails from './MonitorDetails';
import type { CrewFunktionDef } from '../../common/crewFunktionen';
import { CrewFunktionenProvider } from '../../hooks/useCrewFunktionen';
import IntlClientProvider from '../providers/IntlClientProvider';
import MonitorFirecallProvider from './MonitorFirecallProvider';
import useMonitorCrewSync from './useMonitorCrewSync';
import useMonitorSession from './useMonitorSession';

// Leaflet greift beim Import auf `window` zu.
const MonitorMap = dynamic(() => import('./MonitorMap'), { ssr: false });

/**
 * Hintergründe wie im BlaulichtSMS-Dashboard, in dem der Monitor als Kachel
 * steht — so fällt er neben den anderen Kacheln nicht heraus. Die Farben der
 * Einsatzkarte (Blau der Kopfleiste, Rot als Akzent) bleiben.
 */
const BACKGROUNDS = {
  light: { default: '#ededed', paper: '#ffffff' },
  dark: { default: '#252b46', paper: '#0d1121' },
} as const;

function monitorTheme(display: MonitorDisplayConfig, prefersDark: boolean) {
  const mode = monitorPaletteMode(display.theme, prefersDark);
  return createTheme({
    palette: {
      mode,
      primary: appTheme.palette.primary,
      secondary: appTheme.palette.secondary,
      error: appTheme.palette.error,
      background: BACKGROUNDS[mode],
    },
    typography: { fontSize: 14 * display.fontScale },
  });
}

function Clock() {
  const format = useFormatter();
  const now = useNow({ updateInterval: 15 * 1000 });
  return (
    <Box sx={{ textAlign: 'right', lineHeight: 1.1, flexShrink: 0 }}>
      <Typography
        component="div"
        sx={{ fontSize: '1.6em', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}
      >
        {format.dateTime(now, { hour: '2-digit', minute: '2-digit' })}
      </Typography>
      <Typography component="div" sx={{ opacity: 0.85, lineHeight: 1.1 }}>
        {format.dateTime(now, { dateStyle: 'medium' })}
      </Typography>
    </Box>
  );
}

/**
 * Kopfleiste wie in der App: blau mit roter Unterkante, Logo und
 * „Einsatzkarte", dahinter der Einsatz.
 */
function MonitorHeader({ name, preview }: { name: string; preview: boolean }) {
  const t = useTranslations('monitor');
  const tHeader = useTranslations('header');
  const firecall = useFirecall();
  const hasFirecall = firecall.id !== 'unknown';
  return (
    <AppBar
      position="static"
      elevation={0}
      // Im dunklen Schema färbt MUI die Leiste sonst wie das Papier.
      enableColorOnDark
      sx={{ borderBottom: `3px solid ${BRAND_ACCENT}` }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, px: 2, py: 1 }}>
        <Image
          src="/brand/logo-weiss.png"
          alt=""
          width={40}
          height={40}
          priority
          style={{ flexShrink: 0 }}
        />
        <Typography component="h1" sx={{ fontSize: '1.5em', flex: 1, minWidth: 0 }} noWrap>
          {tHeader('appTitle')}
          <Box component="span" sx={{ mx: 1.5, opacity: 0.6 }}>
            ·
          </Box>
          <Box component="span" sx={{ opacity: hasFirecall ? 1 : 0.8 }}>
            {hasFirecall ? firecall.name : t('noFirecall')}
          </Box>
        </Typography>
        {preview && (
          <Typography variant="body2" sx={{ opacity: 0.8 }}>
            {t('previewHint', { name })}
          </Typography>
        )}
        <Clock />
      </Box>
    </AppBar>
  );
}

/** Hält die Zusagen aus BlaulichtSMS aktuell, solange der Monitor läuft. */
function CrewSync({ token }: { token: string }) {
  useMonitorCrewSync(token, useFirecall());
  return null;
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
      <Typography sx={{ fontSize: '2.5em' }} color="text.secondary">
        {t('noFirecall')}
      </Typography>
    </Box>
  );
}

export default function MonitorPage({ token }: { token: string }) {
  const monitor = useMonitorSession(token);
  const language = monitor.session?.config.display.language ?? 'auto';
  const content = <MonitorContent token={token} monitor={monitor} />;
  // Die Sprache des Links gilt vor der des Browsers; bis die Sitzung da ist,
  // spricht der Monitor die des Browsers.
  return language === 'auto' ? (
    content
  ) : (
    <IntlClientProvider locale={language}>{content}</IntlClientProvider>
  );
}

function MonitorContent({
  token,
  monitor,
}: {
  token: string;
  monitor: ReturnType<typeof useMonitorSession>;
}) {
  const t = useTranslations('monitor');
  const { session, mode, failure, ready } = monitor;
  // Kommt mit jedem Abruf der Sitzung neu; nur bei geänderten Werten eine
  // neue Liste, sonst zeichnete die Mannschaft alle 30 Sekunden neu.
  const crewFunktionenKey = JSON.stringify(session?.crewFunktionen ?? null);
  const crewFunktionen = useMemo(
    () => (JSON.parse(crewFunktionenKey) as CrewFunktionDef[] | null) ?? undefined,
    [crewFunktionenKey],
  );
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const theme = useMemo(
    () => (session ? monitorTheme(session.config.display, prefersDark) : createTheme()),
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
      <MonitorFirecallProvider key={session.firecallId ?? 'none'} firecallId={session.firecallId}>
        <CrewSync token={token} />
        <CrewFunktionenProvider funktionen={crewFunktionen}>
          <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            {config.display.showHeader && (
              <MonitorHeader name={session.name} preview={mode === 'preview'} />
            )}
            {failure && (
              <Alert severity="warning" sx={{ borderRadius: 0 }}>
                {t(`failure.${failure}`)}
              </Alert>
            )}
            <Box sx={{ flex: 1, minHeight: 0 }}>
              {config.view === 'map' ? (
                <MonitorMap token={token} config={config.map} home={session.home} />
              ) : session.firecallId ? (
                <MonitorDetails config={config.details} crewDisplay={session.crewDisplay} />
              ) : (
                <IdleDetails />
              )}
            </Box>
          </Box>
        </CrewFunktionenProvider>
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
