# iOS-App

Die iOS-App geht an TestFlight, ist aber noch **nicht im App Store**. Diese Datei beschreibt,
wie sie aufgebaut ist, was sich gegenüber Android unterscheidet und welche Schritte
sie aktiv schalten.

Wie auf Android ist die App eine Capacitor-Hülle, die ihre Seiten vom Server lädt
(`server.url`). Nativ ist nur, was ein Browser nicht kann: Messgeräte über
Bluetooth, Aufzeichnung bei gesperrtem Bildschirm, Live-Standort, Widgets,
Google-Anmeldung und der Umgang mit einem Start ohne Netz.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `capacitor/ios/App/App.xcodeproj` | App `at.ffnd.einsatzkarte` und Erweiterung `EinsatzkarteWidgets`, ab iOS 17 |
| `capacitor/ios/App/App/Native/Shell` | Web-View, Offline-Overlay, Berechtigungen, Benachrichtigungen (Gegenstück zu `MainActivity`) |
| `capacitor/ios/App/App/Native/Measurement` | Plugins `RadiacodeNotification` und `GasDetector`, Bluetooth, Standort |
| `capacitor/ios/App/App/Native/HomeScreen` | Plugin `HomeScreen`, Aufträge der Widgets, stille Pushes |
| `capacitor/ios/App/Widgets` | die Widgets |
| `capacitor/ios/EinsatzkarteKit` | Logik ohne UI als Swift-Paket mit Tests, portiert aus dem Kotlin-Code |

Neue Dateien in `App/Native`, `App/Widgets` und `App/Config` nimmt Xcode von
selbst auf (synchronisierte Ordner), die Projektdatei ändert sich dabei nicht.
`CapApp-SPM/Package.swift` gehört der Capacitor-CLI und wird bei `cap sync`
überschrieben.

**Gleiche Namen wie auf Android.** Plugins, Methoden, Ereignisse und Felder
heißen gleich, die Web-App unterscheidet die Plattformen fast nie. Wer ein Plugin
auf einer Seite ändert, ändert es auf der anderen mit.

## Bauen und testen

Nötig ist ein Mac mit Xcode, ein Account ist es nicht.

`capacitor/ios/App/App/GoogleService-Info.plist` liegt **nicht im Repo**. Einmal
erzeugen (braucht Zugriff auf das Firebase-Projekt), neue Worktrees bekommen die
Datei dann über `npm run worktree` aus dem Haupt-Checkout:

```bash
npx firebase-tools apps:sdkconfig IOS --project ffn-utils \
  -o capacitor/ios/App/App/GoogleService-Info.plist
```

```bash
npm run test:ios     # Swift-Tests von EinsatzkarteKit, ohne Simulator
npm run build:ios    # Debug-Build für den Simulator
```

`build:ios` nennt am Ende den Befehl zum Installieren. Einen anderen Server stellt
man in den iOS-Einstellungen unter „FFN Einsatzkarte" ein oder im Simulator mit:

```bash
xcrun simctl spawn booted defaults write at.ffnd.einsatzkarte server_url_override https://einsatz-dev.ffnd.at
```

### Auf dem eigenen iPhone

Dafür muss die Apple-ID des Teams in Xcode hinterlegt (Settings → Accounts) und am
iPhone der Entwicklermodus eingeschaltet sein. Zertifikat und Profile legt Xcode
selbst an, die Schritte unter [Aktivieren](#aktivieren) braucht es dafür nicht.

```bash
cd capacitor
npm ci --ignore-scripts
CAP_DIAGNOSTICS=1 npx cap sync ios
open ios/App/App.xcodeproj   # Schema „App" und das iPhone wählen, dann ⌘R
```

## Was anders ist als auf Android

- **Nur Server unter `ffnd.at` und `nip.io`.** WKWebView führt einen Service Worker
  nur auf Domains aus, die in `WKAppBoundDomains` stehen, und ohne ihn gäbe es
  keinen Offline-Modus. Eine Adresse außerhalb verwirft die App beim Start mit
  einem Hinweis. Die Liste steht in `Info.plist` und in `ServerURLPolicy.swift`;
  Apple erlaubt höchstens zehn.
- **Einstellungen** (Server-URL, selbstsignierte Zertifikate) liegen in den
  iOS-Einstellungen statt in einer eigenen Seite. Selbstsignierte Zertifikate
  gelten nur für `nip.io` und `localhost`, nie für `ffnd.at`.
- **Die Seite reicht bis zum unteren Bildschirmrand**, der Home-Balken liegt darüber.
  Sonst bliebe dort ein leerer Streifen. Feste Knöpfe brauchen deshalb mindestens
  16 px Abstand nach unten.
- **Berechtigungen fragt iOS genau einmal.** Eine Ablehnung ist sofort
  `permanentlyDenied` und führt in die Einstellungen.
- **Anheften geht über das Schnellstart-Widget.** iOS lässt Apps keine Symbole auf
  den Startbildschirm legen. „Anheften" nimmt die Seite in die Auswahl des Widgets
  auf und erklärt, wie man es hinzufügt. Entfernen lässt sie sich noch nicht.
- **Knöpfe im Widget, die etwas speichern, öffnen die App.** Gespeichert wird über
  die Web-Oberfläche, und iOS hält sie im Hintergrund an. Mehr dazu in
  [startbildschirm.md](startbildschirm.md#ios-app).
- **„App beenden" gibt es nicht.** Apple verbietet Apps, sich selbst zu beenden.
- **Zurück** ist die Wischgeste vom linken Rand statt der Zurück-Taste.
- **Widgets aktualisieren sich seltener.** Android zeichnet bei jeder FCM-Nachricht
  neu. iOS drosselt stille Pushes und liefert sie nicht aus, wenn der Benutzer die
  App aus der App-Übersicht gewischt hat. Die Zeitangaben laufen trotzdem weiter,
  das Widget rechnet sie selbst. **Für Warnungen im Atemschutz ist das Widget
  deshalb nicht gedacht**, die kommen als geplante Benachrichtigung.
- **Atemschutzwarnungen** plant die App als lokale Benachrichtigung mit Ton und
  Stufe „dringend" (`nativeLocalNotifications.ts`), und zwar alle offenen Warnungen
  eines Trupps auf einmal, weil iOS die Seite im Hintergrund anhält. iOS hält höchstens 64 geplante
  Benachrichtigungen je App. Am Stummschalter kommen sie nicht vorbei, dafür bräuchte es Apples Sondergenehmigung für
  „Critical Alerts".
- **Hinweis während einer Messung:** Statt der dauerhaften Benachrichtigung gibt es
  einen Hinweis, sobald die App im Hintergrund liegt. Er nennt nur den Zustand und
  keine Messwerte, denn iOS lässt sie nicht laufend ändern und ein alter Wert sähe
  aktuell aus. Ohne Erlaubnis für Mitteilungen fehlt er, gemessen wird trotzdem.
- **„Aufzeichnung unterbrochen":** Beendet iOS die App, kann sie ihren Hinweis nicht
  zurücknehmen. Deshalb liegt während einer Aufzeichnung immer eine zweite
  Benachrichtigung fünf Minuten in der Zukunft, die die laufende App jede Minute
  weiterschiebt. Sie erscheint also nur, wenn niemand mehr aufzeichnet.
- **GPS-Ausfall während einer Messung:** Messpunkte entstehen nur mit einer Position,
  die höchstens 30 Sekunden alt ist, der Live-Standort wird höchstens fünf Minuten
  lang mit der letzten Position fortgeschrieben (`FixAge.swift`). Die längere Grenze
  gilt, weil ein still liegendes Telefon oft keine neuen Positionen bekommt.
- **GPS-Spur ohne Netz:** Punkte warten in der App, bis sich die Linie lesen lässt,
  und werden dann gesammelt angehängt. Beendet iOS die App vorher, sind die
  wartenden Punkte verloren.
- **Nur mit genauem Standort.** Ist „Genauer Standort" aus, liefert iOS Positionen,
  die um Kilometer danebenliegen. Die App fragt beim Start einmal nach und verwirft
  ungenaue Positionen; ohne Zustimmung entstehen weder Messpunkte noch Live-Standort.
- **`nip.io` nur für Entwicklung.** Unter `nip.io` kann jeder eine Seite anbieten.
  Solche Adressen öffnet die App in Safari, außer sie ist selbst auf einen Server
  dort eingestellt.
- **Im Hintergrund hält der Standort die App wach.** Ohne Standortfreigabe kann iOS
  sie anhalten; dann stocken Messung und Wiederverbinden. Das Gasmessgerät nutzt
  ihn wie auf Android nur während der Aufzeichnung.
- **„Tracking beenden" im Hinweis** beendet die Aufzeichnung sofort nativ, weil die
  Seite im Hintergrund schlafen kann.
- **Kopplung des Gasmessgeräts:** iOS fragt den Zahlencode beim ersten geschützten
  Lesezugriff ab. Bricht die allererste Kopplung ab, versucht die App es nicht von
  selbst erneut. Bei einem schon gekoppelten Gerät gibt sie erst nach drei
  Verschlüsselungsfehlern in Folge auf, am Rand der Reichweite kommen sie vor.
- **Absturz der Web-View:** iOS beendet ihren Prozess bei Speichermangel. Die App
  lädt die Seite neu und meldet den Fall an Crashlytics.

## Aktivieren

Solange die Repository-Variable `IOS_BUILD_ENABLED` nicht `true` ist, überspringt
GitHub beide Workflows ([ios-ci.yml](../.github/workflows/ios-ci.yml),
[ios-release.yml](../.github/workflows/ios-release.yml)), ohne einen Runner zu
starten. Die Reihenfolge unten ist die nötige.

### 1. Account

- [x] Apple Developer Program beitreten (99 USD im Jahr). Als Organisation braucht
      es eine D-U-N-S-Nummer, dafür steht dann die Feuerwehr als Anbieter im Store.
      Apple erlässt gemeinnützigen Organisationen in manchen Ländern die Gebühr;
      ob das hier geht, vorher prüfen.
- [x] Team-ID in `APPLE_TEAM_ID` in [iosApp.ts](../src/common/iosApp.ts) und als
      `DEVELOPMENT_TEAM` im Xcode-Projekt eintragen, ein Test hält beide gleich.
      Danach liefert der Server `/.well-known/apple-app-site-association` aus,
      Passkeys in der App hängen davon ab.

### 2. Kennungen

Unter „Certificates, Identifiers & Profiles":

- [ ] App Group `group.at.ffnd.einsatzkarte`
- [ ] App-ID `at.ffnd.einsatzkarte` mit App Groups, Push Notifications, Associated
      Domains, App Attest, Time Sensitive Notifications und Sign in with Apple.
      Nach jeder Änderung hier das Profil neu erzeugen und das Secret ersetzen,
      sonst scheitert das Signieren.
- [ ] App-ID `at.ffnd.einsatzkarte.widgets` mit App Groups
- [ ] Zertifikat „Apple Distribution", als `.p12` mit Passwort exportieren
- [ ] je App-ID ein Provisioning Profile „App Store Connect"
- [ ] APNs-Schlüssel (`.p8`)
- [ ] Schlüssel „Sign in with Apple" (`.p8`) für die App-ID der App

### 3. Firebase

Die App ist im Projekt schon registriert. `GoogleService-Info.plist` erzeugt man
wie unter [Bauen und testen](#bauen-und-testen) und hinterlegt sie in GitHub als
Secret (Schritt 5).

- [ ] Projekteinstellungen → Cloud Messaging: APNs-Schlüssel hochladen. Ohne ihn
      kommen keine Widget-Nachrichten an.
- [ ] Projekteinstellungen → Allgemein: Team-ID an der iOS-App eintragen
- [ ] App Check → App Attest für die iOS-App einschalten. Vor einer Erzwingung für
      Firestore müssen dort gültige Anfragen von iOS zu sehen sein.
- [ ] Authentication → Anmeldemethode → Apple einschalten. Services-ID bleibt
      leer, die braucht nur das Web. Unter „OAuth-Codefluss" Team-ID,
      Schlüssel-ID und privaten Schlüssel eintragen: Ohne sie lässt sich der
      Zugriff beim Löschen des Kontos nicht widerrufen.
- [ ] iOS-Key einschränken, siehe [api-keys.md](api-keys.md#ios-key)

### 4. App Store Connect

- [ ] App anlegen (Bundle-ID `at.ffnd.einsatzkarte`, Hauptsprache Deutsch)
- [ ] API-Schlüssel mit der Rolle „App Manager" erstellen
- [ ] Angaben zum Datenschutz ausfüllen, passend zu `PrivacyInfo.xcprivacy`

### 5. GitHub

Dateien als Base64, etwa mit `base64 -i datei | pbcopy`.

| Art | Name | Inhalt |
| --- | --- | --- |
| Secret | `IOS_GOOGLE_SERVICE_INFO_BASE64` | `GoogleService-Info.plist` |
| Secret | `IOS_DISTRIBUTION_CERTIFICATE_BASE64` | `.p12` |
| Secret | `IOS_DISTRIBUTION_CERTIFICATE_PASSWORD` | Passwort dazu |
| Secret | `IOS_PROFILE_APP_BASE64` | Profil der App |
| Secret | `IOS_PROFILE_WIDGETS_BASE64` | Profil der Widgets |
| Secret | `APP_STORE_CONNECT_API_KEY_BASE64` | `.p8` des API-Schlüssels |
| Secret | `APP_STORE_CONNECT_API_KEY_ID` | Schlüssel-ID |
| Secret | `APP_STORE_CONNECT_API_ISSUER_ID` | Issuer-ID |
| Variable | `APPLE_TEAM_ID` | Team-ID |
| Variable | `IOS_BUILD_ENABLED` | `true`, **zuletzt setzen** |
| Variable | `IOS_STORE_RELEASE_ENABLED` | `true` erst nach der ersten Freigabe im [App Store](#app-store) |

`ios-ci.yml` braucht keine Secrets, dort genügt eine leere Plist zum Übersetzen.

Zertifikat und Profile laufen nach einem Jahr ab und müssen dann neu hinterlegt
werden.

### 6. Am Gerät prüfen

Das alles geht weder im Simulator noch ohne Account und ist **ungetestet**:

- [ ] Radiacode und Gasmessgerät verbinden, Aufzeichnung bei gesperrtem Bildschirm
- [ ] Live-Standort und GPS-Spur im Hintergrund, auch nach Verlust der Verbindung
- [ ] „Aufzeichnung unterbrochen" nach einem erzwungenen Ende der App
- [ ] Aufzeichnung mit ausgeschaltetem „Genauer Standort"
- [ ] Widgets nach einer stillen Push-Nachricht
- [ ] Atemschutzwarnung bei gesperrtem Bildschirm und im Fokus-Modus
- [ ] Passkey-Anmeldung in der App
- [ ] „Mit Apple anmelden": neues Konto, Verknüpfen im Profil, Abbrechen,
      danach Live-Standort (native Sitzung)
- [ ] Konto löschen mit Apple; die App fehlt danach in den iOS-Einstellungen
      unter „Mit Apple anmelden"
- [ ] App Attest: Schreibzugriffe der nativen Teile ohne Ablehnung
- [ ] Kaltstart im Flugmodus, danach Reconnect

### 7. Prüfung durch Apple

Diese Punkte können zur Ablehnung führen und brauchen vor der Einreichung eine
Entscheidung:

- [x] **4.8, Anmeldung:** Wer Google anbietet, muss in der Regel eine Alternative
      anbieten, die Name und E-Mail schützt, etwa „Mit Apple anmelden". Apps nur
      für die eigene Organisation sind teils ausgenommen. Eingebaut, siehe
      [auth-und-origins.md](auth-und-origins.md#mit-apple-anmelden).
- [ ] **4.2, Mindestfunktion:** Eine App, die nur eine Website zeigt, lehnt Apple
      ab. In den Prüfhinweisen Messgeräte, Widgets und Offline-Modus nennen.
- [ ] **3.2, geschlossener Kreis:** Die App nützt nur freigeschalteten Benutzern.
      Zu klären ist, ob sie „nicht gelistet" erscheint oder über Apple Business
      Manager verteilt wird.
- [x] **5.1.1, Konto löschen:** Apps mit Registrierung brauchen das Löschen des
      Kontos in der App. Eingebaut auf der Profilseite, siehe
      [auth-und-origins.md](auth-und-origins.md#eigenes-konto-löschen).
- [ ] Offene Risiken in [ios-app-store.md](ios-app-store.md#offene-risiken-bei-der-prüfung) klären
- [ ] Demo-Zugang mit Beispieldaten und Datenschutz-URL bereitstellen
- [ ] Hintergrund-Standort und Bluetooth in den Prüfhinweisen begründen

## Versionen

[ios-release.yml](../.github/workflows/ios-release.yml) lädt zu TestFlight hoch,
bei einem Push auf `main` ebenso wie bei einem Release. In den App Store kommt nur ein
Release, siehe [App Store](#app-store).

iOS erlaubt nur Zahlen in der Version. Ein Release `v3.4.0` wird zu `3.4.0`, ein
Build von `main` danach zur nächsten Patch-Version `3.4.1`, weil Apple eine
veröffentlichte Version für weitere Builds sperrt. Die Build-Nummer besteht aus
Commit-Zähler, Laufnummer und Versuch.

### Externe Tester

Nach dem Upload wartet der Job „Publish to external testers", bis Apple den Build
verarbeitet hat, ordnet ihn der TestFlight-Gruppe **Extern** zu und reicht ihn zur
**Beta-Prüfung** ein ([distribute.ts](../src/server/appStoreConnect/distribute.ts)).
Externe Tester bekommen ihn erst nach Apples Freigabe. Der Text „Zu testen" ist
derselbe wie „Was ist neu" im Play Store. Die interne Gruppe erhält jeden Build
automatisch.

Apple prüft je Version nur einen Build gleichzeitig. Wartet dort noch ein anderer,
endet der Job mit einer Warnung, und man reicht den neuen Build später von Hand
ein.

### App Store

**Die erste Version reicht man von Hand ein.** Texte, Prüfhinweise und Angaben zum
Datenschutz stehen fertig in [ios-app-store.md](ios-app-store.md):

1. Offene Punkte unter [Prüfung durch Apple](#7-prüfung-durch-apple) und
   [Am Gerät prüfen](#6-am-gerät-prüfen) erledigen
2. In App Store Connect eine Version anlegen, die Texte einfügen, den Build eines
   Releases auswählen und einreichen
3. Nach Apples Freigabe die Repository-Variable `IOS_STORE_RELEASE_ENABLED` auf `true`
   setzen

Danach reicht der Job „Submit to the App Store" den Build jedes GitHub-Releases selbst
ein ([submitForReview.ts](../src/server/appStoreConnect/submitForReview.ts)), und Apple
veröffentlicht ihn nach der Freigabe automatisch (`AFTER_APPROVAL`). Beschreibung und
Screenshots übernimmt Apple aus der vorigen Version. „Was ist neu" kommt aus der
Zusammenfassung des Releases, **ohne Sätze über andere Plattformen**: Apple lehnt Texte
ab, die Android nennen (Richtlinie 2.3.10).

In diesen Fällen reicht der Job nichts ein, ändert nichts und endet mit einer Warnung:

- Es war noch nie eine Version im Store.
- Apple prüft gerade eine andere Version, oder sie wartet auf die Veröffentlichung.
- Apple hat etwas abgelehnt. Dann muss jemand in App Store Connect antworten.

Danach holt man es mit `gh workflow run ios-release.yml --ref v3.4.0` nach. Das nächste
Release tut es nur, wenn sich dann wieder etwas an der iOS-App geändert hat.

Eine von Hand vorbereitete, noch nicht eingereichte Version übernimmt der Job und
ersetzt dabei Versionsnummer, Build und „Was ist neu".

### Xcode-Version

Beide iOS-Workflows laufen auf dem Runner `xcode-27`. Ab April 2027 nimmt Apple nur
noch Builds mit dem iOS-27-SDK an (Meldung ITMS-90725), und `macos-latest` bringt
nur Xcode 26 mit. Das Label ist an die Hauptversion gebunden: Verlangt Apple das
nächste SDK, muss man es in [ios-ci.yml](../.github/workflows/ios-ci.yml) und
[ios-release.yml](../.github/workflows/ios-release.yml) von Hand anheben.

### Wann ein Mac läuft

Mac-Runner sind knapp und langsam, deshalb starten sie nur bei Änderungen an der
iOS-App. Als solche zählt alles unter `capacitor/` außer `capacitor/android/` und
`capacitor/build.sh`.

- **Pull Request:** [ios-ci.yml](../.github/workflows/ios-ci.yml) bildet eine
  Prüfsumme über diese Dateien. Lief der Build im selben PR mit genau diesem Stand
  schon durch, wird er übersprungen, etwa wenn ein weiterer Push nur die Web-App
  betrifft.
- **Release:** Hat sich seit dem vorigen Release-Tag nichts an der iOS-App
  geändert, entsteht kein neuer Build. In TestFlight und im Store fehlen dann
  Versionsnummern, das ist zulässig.
- **Von Hand:** Ein manueller Lauf baut immer. Schlug der Build eines Releases
  fehl, holt man ihn mit dessen Versionsnummer nach:
  `gh workflow run ios-release.yml --ref v3.4.0`. Das ist wichtig, weil das
  nächste Release nur mit diesem Tag vergleicht und die Änderung sonst nicht
  mehr bemerkt.
