# Basis-URL, erlaubte Origins und Cron-Aufrufer

Cloud Run stellt die öffentliche URL **nicht** als Umgebungsvariable bereit —
Custom Domains sind dem Container unbekannt. Die Origin kommt deshalb aus dem
Request: Cloud Run reicht den Original-`Host` durch und setzt
`X-Forwarded-Proto`. Zuständig ist [src/server/auth/baseUrl.ts](../src/server/auth/baseUrl.ts):

- `requestOrigin()` — Origin aus den Forwarded-Headern, geprüft gegen die
  Allowlist. Für WebAuthn zwingend, weil RP ID und Origin sich zwischen Prod,
  Dev und localhost unterscheiden.
- `getBaseUrl()` — dasselbe, mit `NEXTAUTH_URL` als Fallback für request-lose
  Kontexte (E-Mail-Versand, Hintergrund-Jobs). Für generierte Links verwenden.

Ohne `PASSKEY_ALLOWED_ORIGINS` gilt `NEXTAUTH_URL` plus `http://localhost:3000`.
**Außerhalb von Produktion** wird zusätzlich jede Loopback-Adresse akzeptiert
(`localhost`, `127.0.0.1`, `::1`) — unabhängig von Port und Schema, damit
`next dev -p 3001` und `npm run dev:https` (dort lautet die Origin
`https://localhost:3000`) nicht an einer auf einen Port festgelegten Allowlist
scheitern. LAN-IPs und Tunnel-Domains bleiben außen vor: über http sind sie kein
Secure Context, dort verweigert schon der Browser die WebAuthn-Ceremony. Wer sie
braucht (z.B. `*.nip.io` mit TLS für Gerätetests), trägt sie explizit in
`PASSKEY_ALLOWED_ORIGINS` ein.

Wird eine Origin abgelehnt, protokolliert `requestOrigin()` sie zusammen mit der
Allowlist — der Aufrufer sieht sonst nur `passkey: request origin is not allowed`.

## `req.nextUrl.origin` ist nicht die öffentliche Adresse

**In einem Route Handler nie `req.nextUrl.origin` als Basis einer Weiterleitung
oder eines nach außen gegebenen Links verwenden.** Next.js baut `nextUrl` aus der
Adresse, auf die der Server hört — im Container von Cloud Run ist das
`0.0.0.0:8080`, und mit `X-Forwarded-Proto: https` entsteht daraus ein
`https://0.0.0.0:8080`. Lokal fällt das nicht auf, weil dort beides
zusammenfällt.

Sichtbar geworden ist es am OAuth-Flow des MCP-Zugangs: `/api/oauth/authorize`
leitete auf `https://0.0.0.0:8080/oauth/consent?…` weiter, womit der Browser in
einer Sackgasse landete, und der `WWW-Authenticate`-Header von `/api/mcp` wies
auf einen Resource-Metadata-Pfad unter derselben Adresse. Beide nehmen jetzt
`getBaseUrl()` bzw. `getOauthIssuer()` als Basis. Eine relative `Location` wäre
zwar auch zulässig (RFC 7231), aber die absolute URL ist dieselbe, die schon im
Issuer und in der Discovery steht — eine Quelle für alle.

## CRON_INVOKER_EMAILS

`CRON_INVOKER_EMAILS` ist eine komma-separierte Allowlist der
Service-Account-Adressen, die zeitplan-gesteuerte Endpoints aufrufen dürfen
(`/api/fahrtenbuch/weekly-report` und `/api/atemschutz/ueberwachung-check`).
Beim Atemschutz ruft nicht nur Cloud Scheduler an, sondern auch eine
Cloud-Tasks-Aufgabe zum berechneten Termin — mit dem OIDC-Token desselben
Kontos, die Allowlist gilt also unverändert (siehe
[atemschutzueberwachung.md](atemschutzueberwachung.md)).
**Pflicht für diese Endpoints:**
Ohne die Variable lehnt `cronRequired` jeden Aufruf ab (fail closed) — ein
offener Endpoint, der Mails an gepflegte Verteilerlisten verschickt, wäre ein
Mail-Relay. In Cloud Run setzt terraform den Wert als Env-Var des Dienstes
(`local.cron_invoker_emails` im jeweiligen Root), abgeleitet aus dem Projekt
und den Namen der Invoker-Service-Accounts. Die Liste enthält die Invoker
**beider** Umgebungen, weil Dev und Prod dasselbe GCP-Projekt teilen; deren
Namen unterscheidet `name_suffix` des Moduls `cloud-scheduler`. Ein
`check`-Block im Root prüft, dass der tatsächliche Invoker auf der Liste steht.

**Bewusst kein Secret-Manager-Secret:** Der Wert ist eine Kennung, kein
Geheimnis — wer die Adresse kennt, kann kein Token dafür ausstellen, dazu
braucht es IAM-Rechte auf den Service Account.

## Der Firebase-Auth-Handler unter der eigenen Domain

`authDomain` zeigt in der Firebase-Konfiguration auf
`<projekt-id>.firebaseapp.com`. Damit läuft jeder Google-Login über eine **fremde
Origin**, und daran scheitert er in WebKit-Browsern:

- `signInWithPopup` gibt sein Ergebnis per `postMessage` an `window.opener`
  zurück. Bluefy und andere WKWebView-Browser öffnen `window.open` als
  eigenständigen Tab ohne diese Beziehung — der Handler bleibt als weiße Seite
  stehen, ohne Fehler und ohne Rückweg. Aufgefallen ist es in Bluefy, das auf
  dem iPhone als einziger Browser Web Bluetooth mitbringt und damit der einzige
  Weg zum Radiacode ist — WebKit selbst kennt die API nicht.
- `signInWithRedirect` bräuchte Storage auf der Handler-Domain. Die ist dort
  Third-Party und wird von WebKit blockiert.

Der von Firebase dokumentierte Ausweg: `/__/auth/*` unter der **eigenen**
Domain ausliefern und `authDomain` dorthin zeigen lassen. Dann ist der ganze
Ablauf same-origin — ohne Popup, ohne Third-Party-Storage. Beteiligt sind:

| Stelle | Aufgabe |
| --- | --- |
| [next.config.js](../next.config.js) | Rewrite `/__/auth/:path*` → `https://<authDomain>/__/auth/:path*`. **Immer aktiv**, unabhängig vom Schalter — nur so lässt sich der Weg auf einem einzelnen Gerät ausprobieren. |
| [authDomain.ts](../src/components/firebase/authDomain.ts) | Entscheidet, ob `initializeApp` die eigene Domain als `authDomain` bekommt. |
| [signInStrategy.ts](../src/components/firebase/signInStrategy.ts) | Popup oder Redirect. Bei aktivem Proxy **immer** Redirect, auf jedem Gerät. |
| [firebase-ui-login.tsx](../src/components/firebase/firebase-ui-login.tsx) | wendet das auf den Web-Login an (`signInFlow`) |
| [patterns.ts](../src/worker/patterns.ts) | `NetworkOnly` für `/__/auth/*` — der Service Worker darf den Handler nicht zwischenspeichern. |

### Schalter

Es gewinnt jeweils das Nähere:

1. `NEXT_PUBLIC_FIREBASE_AUTH_PROXY=true` — Voreinstellung je Umgebung, als
   Repository-Variable gesetzt und beim Image-Build ins Bundle inlined.
2. `?authProxy=1` bzw. `?authProxy=0` in der URL — schaltet für dieses Gerät um
   und merkt sich die Wahl.
3. der gemerkte Wert im `localStorage` (`firebaseAuthProxy`).

Davon getrennt steht die Frage, ob Popup oder Redirect verwendet wird: Bei
aktivem Proxy gilt **immer** Redirect. `?signInFlow=popup` ist der Notausstieg
zurück auf den alten Weg, `?signInFlow=redirect` nimmt ihn wieder zurück; auch
diese Wahl wird im `localStorage` gemerkt (`firebaseSignInFlow`) und wirkt nur
bei aktivem Proxy — ein Redirect auf die fremde Handler-Domain wäre schlechter
als das Popup, nicht besser.

Zum Ausprobieren genügt daher ein Aufruf von
`https://einsatz-dev.ffnd.at/login?authProxy=1`; für alle anderen Benutzer
ändert sich nichts.

### Warum keine Geräteerkennung

Zuerst stand hier eine: Redirect nur auf iOS, sonst das angenehmere Popup. Das
war der falsche Ansatz. iPadOS meldet sich seit Version 13 als `Macintosh` und
ist nur an `navigator.maxTouchPoints` vom echten Mac zu unterscheiden;
WKWebView-Browser bringen eigene Kennungen mit, und mit jedem iOS-Update kann
sich das wieder ändern. Greift die Erkennung nicht, fällt der Login lautlos auf
genau den Popup-Weg zurück, der in WebKit kaputt ist — ohne Fehler, ohne
Hinweis. Eine Weiche, deren Fehlerfall der Fehler selbst ist, taugt nicht.

Mit erst-party Handler ist der Redirect überall unterstützt, und auf der
Anmeldeseite kostet der Seitenneuaufbau nichts — es gibt kein Formular, das
dabei verloren geht. Deshalb: ein Weg statt zwei.

### Die Schalter gelten pro Origin — inklusive Port

Ein `?authProxy=1` auf `https://localhost:3000` wirkt auf
`https://localhost:3001` nicht, und weil die Voreinstellung „aus" ist, läuft
dort der erste Aufruf wieder über `firebaseapp.com`. Wer beim Testen den Port
wechselt, muss den Parameter erneut mitgeben.

Sichtbar wird das an der Diagnosezeile: `authDomain=` nennt die Domain, mit
der die Firebase-App tatsächlich angelegt wurde, und die steht **für die
Lebensdauer der Seite fest** — sie wird beim Laden des Moduls entschieden,
nicht bei jedem Anmeldeversuch neu.

### Welche Anmeldeoberfläche eigentlich läuft

Im Browser rendert [LoginUi.tsx](../src/components/pages/LoginUi.tsx)
**FirebaseUI**, in der Android-App stattdessen `NativeLoginPanel`. FirebaseUI
bringt seinen eigenen Ablauf mit — der Popup-/Redirect-Weg wird ihm über
`signInFlow` mitgegeben, nicht über `signInWithGoogle` aus dem
`googleAuthAdapter`.

`StyledLogin.tsx` sieht wie die Anmeldeseite aus, ist aber **nirgends
importiert**. Wer dort etwas ändert, ändert nichts an der laufenden App.

**FirebaseUI darf je Container nur einmal gestartet werden.** `ui.start()`
setzt die zuvor gestartete Instanz zurück (`if (In) { … In.reset() }` in
FirebaseUIs Render-Funktion), und `reset()` verwirft ein **laufendes**
Einlösen: Ergebnis auf `{user: null, credential: null}`, `redirectStatus`
gelöscht. Beim Redirect-Weg beginnt das Einlösen sofort beim Seitenaufbau —
ein zweiter Start dazwischen lässt die Anmeldung auf FirebaseUIs Wegwerf-App
`[DEFAULT]-firebaseui-temp` hängen, wo sie unsere App nie erreicht, und zwar
ohne Fehler und ohne Rückmeldung. Genau zwei Aufrufe passieren aber
regelmäßig, weil React Effekte im StrictMode doppelt aufruft; beim Popup
fällt es nicht auf, weil zwischen Seitenaufbau und Klick Sekunden liegen.
Dagegen steht [widgetGuard.ts](../src/components/firebase/widgetGuard.ts) —
bewusst ohne Gegenstück zum Freigeben, siehe dort.

Daraus folgt auch, dass FirebaseUI die Kontenverknüpfung bestimmt: Zu einer
Adresse, die schon ein Google-Konto hat, verweigert es den E-Mail-Weg mit
„You've already used … Sign in with Google to continue". Ein Login per
E-Mail-Link ist für solche Konten also kein Ausweichweg.

### Voraussetzung in der Google Cloud Console

**Jede Origin, die den Handler ausliefert, muss beim OAuth-Client als
Redirect-URI eingetragen sein** — `https://<origin>/__/auth/handler`. Fehlt
sie, antwortet Google mit `redirect_uri_mismatch`, und zwar erst mitten im
Login. Betroffen ist der Client „Web client (auto created by Google Service)"
im GCP-Projekt; einzutragen sind

- `https://einsatz.ffnd.at/__/auth/handler`,
- `https://einsatz-dev.ffnd.at/__/auth/handler`,
- `http://localhost:3000/__/auth/handler` für die lokale Entwicklung.

Der bestehende Eintrag `https://<projekt-id>.firebaseapp.com/__/auth/handler`
bleibt stehen — ohne ihn bricht der Login für alle, die den Schalter nicht
gesetzt haben. Ein zusätzlicher Eintrag ändert für den alten Weg nichts, das
Eintragen ist also gefahrlos und muss **vor** dem ersten Test passieren.

Die Domains selbst stehen bereits unter „Authorized domains" in der
Firebase-Konsole; das ist Voraussetzung dafür, dass die App dort überhaupt
anmelden darf, und gilt schon für den Popup-Weg.

## Zwei Sitzungen, und wie die Anmeldung zurückkommt

Die App führt zwei voneinander unabhängige Sitzungen:

- das **NextAuth-Cookie**, aus dem `isAuthorized` kommt. Es schaltet in
  `AppProviders` die gesamte Oberfläche frei und läuft nach einer Stunde ab.
- den **Firebase-Client**, aus dem `hasFirebaseUser` kommt. Ohne ihn liefert
  `useFirebaseCollection` für jede Sammlung `null`, weil die Firestore-Regeln
  `request.auth` verlangen.

Fällt nur der Firebase-Client aus, entsteht ein Zustand ohne Ausweg:
`isSignedIn: N` / `isAuthorized: Y` — angemeldete App, leere Listen, und kein
Login-Bildschirm, weil `isAuthorized` ja stimmt. Das Cookie lässt sich aus
diesem Zustand auch nicht auffrischen, denn `serverLogin()` braucht dafür ein
ID-Token von `auth.currentUser`. Nach spätestens einer Stunde läuft das Cookie
ab und alles beginnt von vorn.

`useFirebaseSessionRecovery` holt den Client zurück, in dieser Reihenfolge:

1. **Native Firebase-Sitzung.** Unter Android meldet `googleAuthAdapter` mit
   `skipNativeAuth: false` auch das native SDK an, und **nur dieses** hält
   seine Anmeldung zuverlässig: ein logcat eines betroffenen Geräts zeigt den
   Benutzer 270 ms nach jedem Prozessstart wieder, offline aus der lokalen
   Persistenz, während die WebView ohne Benutzer hochkommt. Der Hook holt sich
   von dort ein ID-Token und tauscht es über
   `exchangeNativeIdTokenForFirebaseToken` gegen ein Custom Token.
2. **NextAuth-Cookie**, über `createFirebaseTokenForSession`.

Nativ zuerst, weil dieser Weg das Ablaufen des Cookies überlebt — er ist der
einzige, der die Frage „warum muss ich mich nach jedem App-Start neu anmelden"
beantwortet. Kam das Token aus der Session, meldet der Hook zusätzlich das
native SDK an: Live-Standort und Radiacode-Tracking schreiben mit der nativen
Sitzung, nicht mit der des JS-SDK.

Die Claims kommen in beiden Fällen aus dem Benutzerdokument
(`mintFirebaseCustomToken`), nie aus dem vorgelegten Token. Wer ein Token
vorlegt, belegt damit nur seine Identität, nicht seine Rechte — ein Entzug in
Firestore wirkt deshalb sofort, unabhängig vom Anmeldeweg.

Genau **ein** Versuch je Seitenaufbau. Schlägt er fehl, ist die Anmeldung von
Hand fällig; eine Schleife aus Server-Aufrufen wäre das Letzte, was ein Gerät
mit schlechter Verbindung braucht.

### Warum die Sperre beim Abmelden dauerhaft ist

Beim Abmelden sperrt `fbSignOut` den Hook über `suppressSessionRecovery()`,
denn der Firebase-Benutzer fällt weg, bevor `useSession` den Wegfall des
Cookies meldet — ohne die Sperre hielte der Hook dieses Zeitfenster für einen
Ausfall und meldete den Benutzer wieder an.

Diese Sperre lag zunächst in einer Modulvariablen, und damit deckte sie zu
wenig ab. `fbSignOut` schließt mit `window.location.assign('/login')` ab, und
ein harter Reload wirft das Modul weg: im logcat eines Android-Geräts vom
2026-09-22 läuft der Hook 640 ms nach `logout completed` prompt wieder an.
Dort blieb es folgenlos, weil weder native Sitzung noch Cookie übrig waren —
mit einer nativen Sitzung hätte die Brücke den gerade Abgemeldeten daraus
zurückgeholt.

Die Sperre liegt deshalb in `localStorage` und nicht in `sessionStorage`:
scheitert der native `signOut`, überlebt die Firebase-Sitzung im nativen SDK
auch den App-Neustart, und die Sperre muss so weit reichen wie das, wogegen sie
schützt. Aufgehoben wird sie nicht durch Zeitablauf, sondern von
`useFirebaseLoginObserver`, sobald `onAuthStateChanged` wieder einen Benutzer
meldet — also bei der nächsten erfolgreichen Anmeldung, gleich auf welchem Weg.

Jeder Speicherzugriff ist gekapselt. Im privaten Modus und bei gelöschten
Site-Daten wirft schon das Lesen; dann trägt nur noch das Modul-Flag, und das
ist der Stand vor dieser Sperre, kein Grund die Wiederherstellung abzubrechen.

Der native `signOut` selbst wird nicht mehr als Warnung abgetan: `fbSignOut`
versucht ihn ein zweites Mal und meldet danach `logout incomplete` als Fehler.
Eine Anzeige in der Oberfläche gibt es dafür bewusst nicht — der Logout
navigiert unmittelbar danach auf `/login` und verwirft dabei jeden Zustand, der
sie tragen könnte. Die Absicherung ist die dauerhafte Sperre, die Meldung ist
für die Fehlersuche.

## Mit Apple anmelden

Nur in der iOS-App. Apple verlangt es dort neben der Google-Anmeldung; im Web und
auf Android bräuchte es zusätzlich eine Services-ID.

**Kennung im User-Agent.** Die Web-App ist neuer als manche installierte App. Einem
Build ohne Entitlement und Anbieter fehlt die Gegenstelle, der native Aufruf käme
nie zurück. Neue Builds melden sich deshalb mit `EinsatzkarteAppleSignIn`
(`appendUserAgent`), und nur dann erscheint der Knopf
([iosAppFeatures.ts](../src/common/iosAppFeatures.ts)).

**Native Sitzung über ein Custom Token.** Ein Apple-Token lässt sich nur einmal
einlösen, anders als das von Google. Die WebView löst es ein, die nativen Teile
bekommen danach ein Custom Token
([appleAuthAdapter.ts](../src/components/firebase/appleAuthAdapter.ts)). Wer noch
nicht freigeschaltet ist, bekommt keines und bleibt trotzdem angemeldet.

**Verknüpfen im Profil.** Wer bei Apple die E-Mail-Adresse verbirgt, bekäme sonst
ein zweites Konto ohne Rechte. Den Namen liefert Apple nur bei der allerersten
Anmeldung, er wird sofort ins Profil übernommen.

## Eigenes Konto löschen

Auf der Profilseite, auf allen Plattformen und auch für Benutzer, die noch nicht
freigeschaltet sind. Deshalb prüft die Server-Action
([account.ts](../src/app/actions/account.ts)) ein Firebase-ID-Token und nicht
`actionUserRequired()`.

| Gelöscht | Bleibt |
| --- | --- |
| Firebase-Anmeldung, `user`, `userSettings`, Passkeys, `widgetDevice`, OAuth-Tokens, -Codes und -Zustimmungen | Einträge aus dem Dienst samt Namen: Einsatztagebuch, Fahrtenbuch, Atemschutz, Bekleidung, Bug-Reports |
| Verknüpfung am Personaleintrag (`userIds`) | der Personaleintrag selbst |

- **Firebase-Anmeldung zuletzt:** Scheitert ein Schritt davor, kann sich der
  Benutzer noch anmelden und es wiederholen.
- **Abgelehnt** werden Einsatz-Gäste, weil sich mehrere Personen den Zugang teilen,
  und Administratoren, damit die App nicht versehentlich den letzten verliert.
- **Keine Wiederkehr:** Das Sitzungs-Cookie überlebt das Konto. Vor der
  automatischen Freischaltung fragt `hasVerifiedInternalEmail` das Firebase-Konto ab
  und scheitert, wenn es nicht mehr existiert.
- **Apple-Zugriff widerrufen:** Apple verlangt das beim Löschen, und es braucht einen
  frischen Code. Verknüpfte Benutzer bestätigen in der iOS-App daher noch einmal mit
  Apple. Schließen sie den Dialog, wird nichts gelöscht; scheitert nur der Widerruf,
  wird das Konto trotzdem gelöscht. Im Web und auf Android entfällt der Widerruf.

## Automatische Freischaltung interner Benutzer

Wer sich mit einer Adresse der eigenen Domains anmeldet (`INTERNAL_EMAIL_DOMAINS`),
bekommt beim ersten Mal ein Benutzerdokument und die Mitgliedschaft in `ffnd`,
aber nur mit **bestätigter E-Mail-Adresse**
([verifiedInternalEmail.ts](../src/server/auth/verifiedInternalEmail.ts)). Die
Domain allein belegt nichts, weil sich jeder mit jeder Adresse registrieren kann.

- **Das Firebase-Konto entscheidet, nicht das ID-Token.** Ein Token von vor der
  Bestätigung meldet noch bis zu einer Stunde „nicht bestätigt".
- **Google und E-Mail-Link** bestätigen die Adresse von selbst. Wer sich mit Passwort
  registriert, bekommt eine Mail. Ist sie verloren, bestätigt auch „Passwort
  vergessen" die Adresse.
- **Ein bestehendes Benutzerdokument hat Vorrang.** Wer schon freigeschaltet ist,
  behält den Zugang auch ohne bestätigte Adresse.
