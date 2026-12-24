import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Diagnose-Schalter, nur im Debug-Build gesetzt (`capacitor/build.sh`).
 *
 * Beides gehoert **nicht** in einen ausgelieferten Build: `loggingBehavior`
 * schreibt jede `console.*`-Zeile der WebView nach logcat — auch die aus der
 * Anmeldung —, und `webContentsDebuggingEnabled` oeffnet die WebView fuer
 * `chrome://inspect` samt Browserspeicher, in dem die Firebase-Auth-Persistenz
 * liegt. Auf einem Geraet mit aktivem USB-Debugging waere das ein fertiger
 * Weg zur Sitzung des Benutzers.
 */
const diagnostics = process.env.CAP_DIAGNOSTICS === '1';

const config: CapacitorConfig = {
  appId: 'at.ffnd.einsatzkarte',
  appName: 'FFN Einsatzkarte',
  webDir: 'empty',
  // Voreinstellung ist `debug`, und damit endet jede Fehlersuche an einem
  // ausgelieferten Build im Nichts: Ein `adb logcat` zeigt zwar Play Services
  // und den Credential Manager, aber keine einzige Zeile aus der Anmeldung
  // selbst — genau die Schicht, in der die Firebase-Anmeldung stattfindet.
  // Dass der Login auf einem Geraet nicht wiederkommt, war deshalb am Geraet
  // nicht zu belegen, sondern nur aus dem Quelltext zu erschliessen.
  loggingBehavior: diagnostics ? 'production' : 'none',
  android: {
    // Erlaubt `chrome://inspect`. Setzt zusaetzlich USB-Debugging und
    // physischen Zugriff auf das entsperrte Geraet voraus.
    webContentsDebuggingEnabled: diagnostics,
  },
  ios: {
    // Tells the web app that this build can sign in with Apple, see
    // src/common/iosAppFeatures.ts.
    appendUserAgent: 'EinsatzkarteAppleSignIn',
    // Without app-bound domains WKWebView runs no service worker, and with it
    // offline mode is gone. The domains are listed in Info.plist
    // (`WKAppBoundDomains`) and in `ServerURLPolicy.swift`.
    limitsNavigationsToAppBoundDomains: true,
    // Safari Web Inspector, the counterpart of `chrome://inspect`.
    webContentsDebuggingEnabled: diagnostics,
  },
  server: {
    url: 'https://einsatz.ffnd.at',
    cleartext: true,
    allowNavigation: [
      '*.nip.io',
      '*.nip.io:3000',
      '*.ffnd.at',
      '192-168-1-226.nip.io:3000',
    ],
  },
  plugins: {
    // Ohne eigenes Symbol nimmt Android das bunte Launcher-Icon, das in der
    // Statusleiste als weisses Quadrat erscheint. Dasselbe einfarbige Symbol
    // wie die Radiacode-Meldung (RadiacodeForegroundService).
    LocalNotifications: {
      smallIcon: 'ic_stat_einsatzkarte',
      iconColor: '#d32f2f',
    },
    FirebaseAuthentication: {
      skipNativeAuth: true,
      providers: ['google.com', 'apple.com'],
    },
  },
};

export default config;
