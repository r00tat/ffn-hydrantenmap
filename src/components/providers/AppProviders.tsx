'use client';

import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { SessionProvider } from 'next-auth/react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import React, { Suspense } from 'react';
import About from '../../app/about/page';
import {
  isInvitationPage,
  isPublicRoute,
  isReadableSignedOut,
} from '../../common/publicRoutes';
import useAppShellWarmup from '../../hooks/useAppShellWarmup';
import useFirestoreWarmup from '../../hooks/useFirestoreWarmup';
import useFirebaseAppCheck from '../../hooks/useFirebaseAppCheck';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useGlobalErrorReporter from '../../hooks/useGlobalErrorReporter';
import useServerActionErrorDetection from '../../hooks/useServerActionErrorDetection';
import useServiceWorkerUpdate from '../../hooks/useServiceWorkerUpdate';
import styles from '../../styles/Home.module.css';
import SingedOutOneTapLogin from '../auth/SingedOutOneTapLogin';
import ChatMessageDisplay from '../chat/chat-message';
import FirebaseUserProvider from '../firebase/FirebaseUserProvider';
import InvitationPrompt from '../invitation/InvitationPrompt';
import DynamicLogin from '../pages/LoginUi';
import AlarmStack from '../site/AlarmStack';
import AppDrawer from '../site/AppDrawer';
import FeatureGate from '../site/FeatureGate';
import HeaderBar from '../site/HeaderBar';
import CapacitorBackButton from './CapacitorBackButton';
import AiConsentProvider from '../aiConsent/AiConsentProvider';
import ConnectivityProvider from './ConnectivityProvider';
import ErrorBoundary from './ErrorBoundary';
import FirecallLayerProvider from './FirecallLayerProvider';
import FirecallProvider from './FirecallProvider';
import HotkeyProvider from '../hotkeys/HotkeyProvider';
import HoseLineDraftProvider from './HoseLineDraftProvider';
import MapEditorProvider from './MapEditorProvider';
import NativeNotificationTaps from './NativeNotificationTaps';
import SnackbarProvider from './SnackbarProvider';
import TimelineProvider from './TimelineProvider';
import { appTheme } from './theme';

const PositionProvider = dynamic(() => import('./PositionProvider'), {
  ssr: false,
});
const RadiacodeProvider = dynamic(() => import('./RadiacodeProvider'), {
  ssr: false,
});
const GasDetectorProvider = dynamic(() => import('./GasDetectorProvider'), {
  ssr: false,
});
const GpsProvider = dynamic(() => import('./GpsProvider'), {
  ssr: false,
});
const SimulationPanel = dynamic(() => import('../simulation/SimulationPanel'), {
  ssr: false,
});
// Imports GpsProvider and with it Leaflet, which needs `window`.
const RecordingLayerSchemaSync = dynamic(
  () => import('../Map/RecordingLayerSchemaSync'),
  { ssr: false },
);
const GasAlarmWatcher = dynamic(() => import('../Map/GasAlarmWatcher'), {
  ssr: false,
});
const ScbaAlarmWatcher = dynamic(() => import('../Atemschutz/ScbaAlarmWatcher'), {
  ssr: false,
});
const DebugLoggingProvider = dynamic(() => import('./DebugLoggingProvider'), {
  ssr: false,
});
const BugReportProvider = dynamic(() => import('../bugReport/BugReportProvider'), { ssr: false });
// Ohne SSR: Suche und Dokument-Dialoge ziehen Leaflet nach.
const GlobalHotkeys = dynamic(() => import('../hotkeys/GlobalHotkeys'), {
  ssr: false,
});
const LiveLocationProvider = dynamic(() => import('./LiveLocationProvider'), {
  ssr: false,
});
// Startbildschirm der Android-App: Startaktion der Shortcuts und Einsatz-Widget.
const LaunchActions = dynamic(() => import('../homeScreen/LaunchActions'), {
  ssr: false,
});
const WearContextSync = dynamic(() => import('../wear/WearContextSync'), {
  ssr: false,
});
const LaunchMenuSync = dynamic(() => import('../homeScreen/LaunchMenuSync'), {
  ssr: false,
});
const EinsatzWidgetSync = dynamic(
  () => import('../homeScreen/EinsatzWidgetSync'),
  { ssr: false },
);
// Registrierung für die Widget-Nachrichten (docs/startbildschirm.md). Nur in
// der App mit Plugin geladen; im Browser bleibt es bei einem leeren Baustein.
// Die Prüfung sitzt im Loader statt im Render, damit Server und Client gleich
// rendern.
const WidgetDeviceSync = dynamic(
  () =>
    import('../../lib/nativeHomeScreen').then(({ isHomeScreenAvailable }) =>
      isHomeScreenAvailable()
        ? import('../homeScreen/WidgetDeviceSync')
        : { default: () => null },
    ),
  { ssr: false },
);
// Atemschutz-Widget: Stand aus der offenen App und Aufträge der Popups. Wie
// `WidgetDeviceSync` nur in der App mit Plugin geladen. Der Runner braucht
// `FirecallProvider` (gewählter Einsatz) und `SnackbarProvider` (Meldung nach
// dem Rückfall) — beide liegen darüber.
const AtemschutzWidgetSync = dynamic(
  () =>
    import('../../lib/nativeHomeScreen').then(({ isHomeScreenAvailable }) =>
      isHomeScreenAvailable()
        ? import('../homeScreen/AtemschutzWidgetSync')
        : { default: () => null },
    ),
  { ssr: false },
);
// Zusagen-Widget: Stand der Einteilung des jüngsten Einsatzes aus der offenen
// App, ebenfalls nur in der App mit Plugin.
const ZusagenWidgetSync = dynamic(
  () =>
    import('../../lib/nativeHomeScreen').then(({ isHomeScreenAvailable }) =>
      isHomeScreenAvailable()
        ? import('../homeScreen/ZusagenWidgetSync')
        : { default: () => null },
    ),
  { ssr: false },
);
const WidgetActionHost = dynamic(
  () =>
    import('../../lib/nativeHomeScreen').then(({ isHomeScreenAvailable }) =>
      isHomeScreenAvailable()
        ? import('../homeScreen/WidgetActionHost')
        : { default: () => null },
    ),
  { ssr: false },
);
const PermissionOnboardingProvider = dynamic(
  () => import('../permissions/PermissionOnboardingProvider'),
  { ssr: false },
);
const SettingsRedirectDialogProvider = dynamic(
  () => import('../permissions/SettingsRedirectDialogProvider'),
  { ssr: false },
);

interface AppProps {
  children: React.ReactNode;
}

/**
 * Bereitet den Offline-Fall vor: hält die App-Shell für den Kaltstart ohne
 * Netz aktuell und wärmt den Firestore-Cache mit Einsatz- und Gruppendaten
 * vor.
 */
function OfflineWarmup() {
  useAppShellWarmup();
  useFirestoreWarmup();
  return null;
}

function LogedinApp({ children }: AppProps) {
  const [isDrawerOpen, setIsDrawerOpen] = React.useState(false);
  return (
    <HotkeyProvider>
      <FirecallProvider>
        <PositionProvider>
          <RadiacodeProvider>
            <GasDetectorProvider>
              <GpsProvider>
                <LiveLocationProvider>
                  <DebugLoggingProvider>
                    <BugReportProvider>
                      <TimelineProvider>
                        <MapEditorProvider>
                          <FirecallLayerProvider>
                            <HoseLineDraftProvider>
                              <AppDrawer isOpen={isDrawerOpen} setIsOpen={setIsDrawerOpen} />

                              <HeaderBar
                                isDrawerOpen={isDrawerOpen}
                                setIsDrawerOpen={setIsDrawerOpen}
                              />
                              <ChatMessageDisplay />
                              <NativeNotificationTaps />
                              <OfflineWarmup />
                              <RecordingLayerSchemaSync />
                              <AlarmStack>
                                <ScbaAlarmWatcher />
                                <GasAlarmWatcher />
                              </AlarmStack>
                              <SimulationPanel />
                              <GlobalHotkeys />
                              <LaunchActions />
                              <EinsatzWidgetSync />
                              <WearContextSync />
                              <LaunchMenuSync />
                              <WidgetDeviceSync />
                              <AtemschutzWidgetSync />
                              <ZusagenWidgetSync />
                              <WidgetActionHost />
                              <Box
                                className="print-content-root"
                                sx={{ flex: 1, minHeight: 0, overflow: 'auto' }}
                              >
                                <AiConsentProvider>
                                  <FeatureGate>{children}</FeatureGate>
                                </AiConsentProvider>
                              </Box>
                            </HoseLineDraftProvider>
                          </FirecallLayerProvider>
                        </MapEditorProvider>
                      </TimelineProvider>
                    </BugReportProvider>
                  </DebugLoggingProvider>
                </LiveLocationProvider>
              </GpsProvider>
            </GasDetectorProvider>
          </RadiacodeProvider>
        </PositionProvider>
      </FirecallProvider>
    </HotkeyProvider>
  );
}

function AuthorizationApp({ children }: AppProps) {
  const { isAuthorized } = useFirebaseLogin();
  const [isDrawerOpen, setIsDrawerOpen] = React.useState(false);
  const pathname = usePathname();

  // Öffentliche Routen (Fahrtenbuch-Share-Link) rendern ihren Inhalt ohne
  // Anmeldung — und ohne Drawer, HeaderBar und die Einsatz-Provider, die eine
  // Sitzung voraussetzen. Ohne diesen Zweig ersetzt der Login-Bildschirm unten
  // jeden Seiteninhalt, egal was die Route selbst tut.
  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  // Also for accounts that are not approved yet: accepting approves them.
  const invitationPrompt = !isInvitationPage(pathname) && <InvitationPrompt />;

  if (isAuthorized) {
    return (
      <>
        {invitationPrompt}
        <LogedinApp>{children}</LogedinApp>
      </>
    );
  }
  return (
    <>
      {invitationPrompt}
      <HeaderBar isDrawerOpen={isDrawerOpen} setIsDrawerOpen={setIsDrawerOpen} />
      {isReadableSignedOut(pathname) ? (
        children
      ) : (
        <>
          <DynamicLogin />
          <About />
        </>
      )}
    </>
  );
}

function ServiceWorkerUpdateListener() {
  useServiceWorkerUpdate();
  useServerActionErrorDetection();
  return null;
}

/**
 * Der One-Tap-Prompt gehört nicht auf eine Seite, die bewusst ohne Anmeldung
 * bedient wird — er würde Gästen ein Google-Login-Overlay vor das Formular
 * legen.
 */
function OneTapLoginUnlessPublic() {
  const pathname = usePathname();
  if (isPublicRoute(pathname)) return null;
  return <SingedOutOneTapLogin />;
}

export default function AppProviders({ children }: AppProps) {
  useFirebaseAppCheck();
  useGlobalErrorReporter();

  // Achtung beim Erweitern dieser Kette: Alles oberhalb von `AuthorizationApp`
  // läuft auch auf öffentlichen Routen wie `/fahrtenbuch/teilen/*`, die bewusst
  // ohne Anmeldung bedient werden. Ein Provider, der eine Sitzung voraussetzt
  // oder ungefragt UI einblendet, gehört unterhalb von `AuthorizationApp` (dort
  // steht der Bypass) oder muss sich selbst per `isPublicRoute` heraushalten —
  // Vorbild: `OneTapLoginUnlessPublic` weiter oben. Ein Fehler hier bricht die
  // Gastseite still: kein Test schlägt fehl, kein Linter warnt.
  return (
    <ThemeProvider theme={appTheme}>
      <Suspense
        fallback={
          <Typography>
            Loading ... <CircularProgress />
          </Typography>
        }
      >
        <ErrorBoundary>
          <SessionProvider>
            <FirebaseUserProvider>
              <SnackbarProvider>
                <ServiceWorkerUpdateListener />
                <CapacitorBackButton />
                <ConnectivityProvider>
                  <DebugLoggingProvider>
                    <div className={`${styles.container} print-content-root`}>
                      <CssBaseline enableColorScheme />
                      <OneTapLoginUnlessPublic />
                      <SettingsRedirectDialogProvider>
                        <PermissionOnboardingProvider>
                          <AuthorizationApp>{children}</AuthorizationApp>
                        </PermissionOnboardingProvider>
                      </SettingsRedirectDialogProvider>
                    </div>
                  </DebugLoggingProvider>
                </ConnectivityProvider>
              </SnackbarProvider>
            </FirebaseUserProvider>
          </SessionProvider>
        </ErrorBoundary>
      </Suspense>
    </ThemeProvider>
  );
}
