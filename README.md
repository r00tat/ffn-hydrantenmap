# Einsatzkarte der Freiwilligen Feuerwehr Neusiedl am See

[![Coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fr00tat%2Fffn-hydrantenmap%2Fbadges%2Fcoverage-badge.json)](https://github.com/r00tat/ffn-hydrantenmap/actions/workflows/cloud-run.yml)

Die Einsatzkarte begleitet einen Feuerwehreinsatz von der Alarmierung bis zur Abrechnung: Hydranten und Lage auf der Karte, Einsatztagebuch, Fahrzeugeinteilung, Atemschutzüberwachung, Messgeräte und Kostenersatz. Dazu kommen Aufgaben im Feuerwehrhaus wie Fahrtenbuch, Geräte, Bekleidung und Personal.

Sie läuft im Browser, als installierbare Web-App und als native App für Android. Die iOS-App ist auf TestFlight, eine App für Wear-OS-Uhren ist in Arbeit. Die Oberfläche ist auf Deutsch und Englisch verfügbar und funktioniert auch ohne Netz.

Die Applikation ist [Open Source](LICENSE) und kann auch von anderen Feuerwehren auf GCP deployed werden.

## Features

Anleitungen für Benutzer stehen in der App unter „Dokumentation" ([content/docs/de](content/docs/de/index.md)), technische Hintergründe unter [docs/](docs/). Jede Gruppe schaltet nicht benötigte Module selbst ab ([mehr](docs/gruppen-funktionen.md)).

### Karte & Lage

- **Hydrantenkarte** - Hydranten, Saugstellen, Löschteiche, Risikoobjekte und gefährdete Objekte, auch bei großen Datenmengen schnell geladen
- **Lageführung** - Fahrzeuge, Marker, Leitungen, Linien, Flächen und taktische Zeichen je Einsatz, mit Mehrfachauswahl und Rückgängig
- **Ebenen** - Elemente gruppieren, eigene Datenfelder, Heatmap und Interpolation von Messwerten
- **Kartendienste** - Orthofoto, Basemap, OpenStreetMap, Hochwasser- und Risikogebiete, Luftraum; dazu [eigene WMS/WMTS-Ebenen](docs/eigene-kartenebenen.md) je Einsatz
- **Umgebung** - [Verkehrsmeldungen](docs/verkehrsmeldungen.md) für ganz Österreich, Pegelstände, Stromausfälle, Wetterstationen
- **Gelände** - eigenes [Höhenmodell](docs/hoehenmodell.md) mit Höhenlinien, [3D-Ansicht](docs/gelaende-3d.md) und [Wasserstandsmodell](docs/wasserstandsmodell.md)
- **Objektpläne** - Brandschutzpläne, Laufkarten und Fotos zum Risikoobjekt, durchsuchbar nach Melder und Text, mit Texterkennung und Drive-Abgleich ([mehr](docs/objektplaene.md))
- **Live-Standort** - Einsatzkräfte teilen ihre Position, Fahrten werden als Track aufgezeichnet
- **Austausch** - Import und Export für [lagekarte.info](docs/lagekarte-austausch.md), Koordinaten in mehreren Schreibweisen

### Einsatzführung

- **Einsatz-Dashboard** - Einsatzdetails als Widgets, die jeder Benutzer selbst anordnet ([mehr](docs/einsatz-dashboard.md))
- **Einsatztagebuch** - Meldungen, Befehle und Fragen mit Suche, Filter, Erledigt-Vermerk und KI-Zusammenfassung; Fahrzeugzeiten kommen automatisch dazu
- **Geschäftsbuch** - Ein- und Ausgänge nach Stabsfunktionen S1 bis S6
- **Einsatzmittel** - Stärketabelle, Schnelleingabe für mehrere Fahrzeuge, taktische Einheiten vom Trupp bis zur Bereitschaft
- **Einsatzorte** - mehrere Einsatzstellen mit Status, Zeiten und zugewiesenen Fahrzeugen, Import per E-Mail
- **Chat** - Nachrichten im Einsatz mit Push-Benachrichtigung
- **Einsatz teilen** - Gastzugang per Link ohne Anmeldung

### Alarmierung & Einteilung

- **BlaulichtSMS** - Alarme anzeigen, Einsätze daraus anlegen, Doppelalarme zusammenführen, Zusagen übernehmen ([mehr](docs/blaulicht-sms.md))
- **Fahrzeugeinteilung** - Personal per Drag-and-Drop oder am Tablet in der Halle auf Fahrzeuge verteilen
- **Automatischer Einteilungsvorschlag** - besetzt Fahrzeuge nach den Qualifikationen aus BlaulichtSMS, den Einteilungsregeln und dem Rang der Personen ([mehr](docs/einteilung-vorschlag.md))
- **Ausrückeordnung** - welche Fahrzeuge bei welcher Alarmstufe und überörtlich ausrücken
- **Einsatzmonitore** - Karte, Einsatz und Mannschaft auf den Bildschirmen im Feuerwehrhaus, eingebunden in das BlaulichtSMS-Dashboard ([mehr](docs/monitor-einbindung.md))

### Atemschutz

- **Atemschutzüberwachung** - Zeitkontrolle je Trupp mit Druckabfragen, berechneter Rückzugszeit und Druckverlauf ([mehr](docs/atemschutzueberwachung.md))
- **Warnungen** - als Push, bei gesperrtem Bildschirm in der App und als Banner mit Ton auf jeder Seite; auch offline
- **Atemschutzsammelplatz** - Trupps bereitstellen und zuteilen, Geräte und Flaschen per Scan ausgeben ([mehr](docs/atemschutzsammelplatz.md))
- **Füllprotokoll** - Flaschenfüllungen erfassen, drucken und verrechnen
- **Prüfungen** - wiederkehrende Prüfungen von Pressluftatmern, Masken und Flaschen mit Nachweis als PDF ([mehr](docs/atemschutz-pruefungen.md))

### Schadstoff & Messgeräte

- **Gasmessung mit Dräger X-am** - Live-Werte über Bluetooth, Alarm auf jeder Seite, Messpunkte auf der Karte. Neu, mit einem echten Gerät noch nicht erprobt ([mehr](docs/gasmessung.md))
- **Strahlenmessung mit Radiacode** - Live-Dosisleistung über Bluetooth, Dosimetrie und Aufzeichnung auf der Karte
- **Energiespektrum** - Auswertung von Gamma-Spektren mit automatischer Nuklid-Erkennung
- **Strahlenschutz-Rechner** - Abstand, Abschirmung, Aufenthaltszeit, Nuklidaktivität und Fallout
- **Schadstoffdatenbank** - Informationen zu Gefahrstoffen und Schutzanzügen

### Löschwasser & Hochwasser

- **Löschwasserförderung** - Druckverlust, Pumpenstandorte und Höhenprofil entlang der Schlauchleitung ([mehr](docs/loeschwasserfoerderung.md))
- **Pendelverkehr** - Bedarf an Tankfahrzeugen und Vergleich mit der Leitung ([mehr](docs/pendelverkehr.md))
- **Hochwasser und Dammbau** - Überflutung aus dem Höhenmodell, Bedarf an Sandsäcken, Personal und Material ([mehr](docs/dammbau-sandsaecke.md))

### Feuerwehr verwalten

- **Fahrtenbuch** - Fahrten je Fahrzeug, Erfassung per QR-Code ohne Anmeldung, Statistik, PDF-Export und Wochenbericht ([mehr](docs/fahrtenbuch.md))
- **Mängel** - Defekte an Fahrzeugen und Atemschutzgeräten mit Status, Bildern und Verlauf
- **Geräte & Material** - Bestand je Lagerort aus Sybos, Chargen, Sets, Verbrauch im Einsatz und Nachbestell-Hinweis ([mehr](docs/geraete-lager.md))
- **Bekleidung** - Ausgabe, Lagerstand und Wäschen ([mehr](docs/bekleidung.md))
- **Personal** - Personalstand und Qualifikationen für Fahrtenbuch, Bekleidung, Atemschutz und Einteilung ([mehr](docs/personal.md))
- **Kostenersatz** - Berechnung und PDF nach Tarifordnung (LGBl. Nr. 77/2023)
- **Kennzeichenabfrage und Rettungskarten** - Fahrzeugdaten über den ÖBFV-Zugang, dazu die Rettungskarte aus dem Euro-Rescue-Katalog ([mehr](docs/rettungskarten.md))

### Nach dem Einsatz

- **Einsatzbericht** - Druckansicht und PDF mit allen Daten des Einsatzes
- **Sybos-Übertrag** - Einsatzdaten in der Reihenfolge von Sybos zum Kopieren ([mehr](docs/sybos-uebertrag.md))
- **Fotos im Google Drive** - Einsatzfotos direkt in das Shared Drive der Feuerwehr laden ([mehr](docs/einsatz-drive-fotos.md))
- **Sicherung und Archiv** - Einsatz exportieren, sperren und geprüft ins Drive archivieren ([mehr](docs/einsatz-archiv.md))
- **Zeitverlauf** - Einsatz in der Seitenleiste der Karte zurückspielen und sehen, was wann wo dazugekommen ist ([mehr](docs/einsatz-zeitverlauf.md))
- **Audit-Log** - Änderungen nachvollziehen, Gelöschtes wiederherstellen ([mehr](docs/audit-log-und-wiederherstellen.md))

### KI & Schnittstellen

- **Sprachassistent** - legt per Gespräch Elemente, Tagebucheinträge, Trupps und Fahrten an und beantwortet Fragen zum Einsatz ([mehr](docs/ai-sprachassistent.md))
- **MCP-Server** - Claude und andere KI-Programme greifen mit den Rechten des Benutzers auf Einsatzdaten zu ([mehr](docs/mcp-server.md))
- **API** - Einsätze von außen anlegen, mit persönlichen Tokens

### Plattform

- **Offline-Modus** - Tagebuch, Karte und Atemschutz funktionieren ohne Netz und gleichen sich danach ab ([mehr](docs/offline-modus.md))
- **Android-App** - Messgeräte über Bluetooth, Aufzeichnung im Hintergrund, Shortcuts und Widgets am [Startbildschirm](docs/startbildschirm.md)
- **iOS-App** - derzeit auf TestFlight, noch nicht im App Store ([mehr](docs/ios-app.md))
- **Uhr-App für Wear OS** - Fernbedienung für Atemschutz, Messung, Marker und Tagebuch; braucht die Android-App. An einer echten Uhr noch nicht erprobt ([mehr](docs/wear-os.md))
- **Rollen und Rechte** - je Gruppe, etwa Gruppen-Admin, Gerätemeister, Bekleidungswart oder Atemschutzwart ([mehr](docs/berechtigungen.md))
- **Tastenkürzel und globale Suche** - je Gerät einstellbar ([mehr](docs/tastenkuerzel.md))
- **Fehler und Wünsche melden** - direkt in der App, mit Rückmeldung an den Melder ([mehr](docs/bug-reports.md))

### Screenshots

![Einsatzkarte](docs/screenshots/Einsatzkarte.png 'Einsatzkarte')

![Map Layers](docs/screenshots/Map-Layer.png 'Externe Layer')

![Spektrum](docs/screenshots/Nuklid-Spektrum.png 'Nuklid Spektrum')

## Tech Stack

### Frontend

- **Next.js 16** mit App Router und Server Actions
- **React 19** + **TypeScript** (Typprüfung mit Version 7, siehe [Build und Toolchain](docs/build-und-toolchain.md))
- **Material-UI (MUI) v9** inkl. X-Charts und X-Date-Pickers
- **Leaflet** + **React Leaflet** für Karten, **three.js** für die 3D-Ansicht
- **next-intl** für Deutsch und Englisch
- **@dnd-kit** für Drag-and-Drop (Crew-Zuteilung)
- **@react-pdf/renderer** und **pdf-lib** für PDF-Erzeugung, **pdfjs-dist** für Objektpläne
- **Turf**, **proj4**, **geofire-common** für Geodaten-Operationen

### Backend & Daten

- **Firebase**: Firestore (Datenbank), Storage (Dateien), Auth, Cloud Messaging
- **Firebase Admin SDK** für serverseitige Operationen
- **NextAuth.js v5** für Session-Management
- **Google Cloud**: Cloud Run, Cloud Tasks, Cloud Scheduler, Vertex AI (Gemini), Vision, Text-to-Speech, Secret Manager
- **Terraform** (OpenTofu) für Infrastruktur und Deployment
- **Serwist** für PWA / Service Worker mit FCM-Integration

### Mobile

- **Capacitor** als native Hülle für Android und iOS, eigene Plugins in Kotlin und Swift
- **Wear OS** App in Kotlin
- **@capacitor-community/bluetooth-le** für die Verbindung zu Messgeräten
- **@capacitor-firebase/authentication** für Native-Auth

### Tooling

- **Vitest** + **@testing-library/react** für Unit- und Component-Tests
- **Playwright** für Screenshots
- **ESLint 9** + **eslint-config-next**
- **Turbopack** für Entwicklung und Build

## Development

```bash
npm run dev          # Development Server (Turbopack)
npm run build        # Production Build (Turbopack)
npm run start        # Production Server starten
npm run lint         # ESLint Validierung
npm run typecheck    # TypeScript-Prüfung
npm test             # Vitest einmalig ausführen
npm run test:coverage # Tests mit Coverage-Report (coverage/)
npm run check        # Typprüfung, Lint, Tests und Build in einem
```

### Coverage

`npm run test:coverage` schreibt nach `coverage/`: `lcov.info` für die
Coverage-Anzeige in der IDE (z.B. VSCode „Coverage Gutters"), `lcov-report/index.html`
als durchklickbaren Report und `coverage-summary.json` als Grundlage für CI.

In CI läuft der Report im Build-Job von [cloud-run.yml](.github/workflows/cloud-run.yml)
mit. Der Job `Coverage` schreibt daraus die Tabelle in die Job-Summary und bei einem
Pull Request zusätzlich einen Kommentar mit der Abdeckung der geänderten Dateien und
dem Delta gegenüber main. Der Vergleichsstand und der Wert für das Badge oben liegen
auf dem verwaisten Branch `badges`, den [scripts/publish-coverage-badge.sh](scripts/publish-coverage-badge.sh)
bei jedem Push auf main fortschreibt.

Fehlgeschlagene Tests erscheinen ohne weiteres Zutun als Annotation an der betroffenen
Codezeile — Vitest hängt in CI automatisch seinen `github-actions`-Reporter an.

## Android App

Der Capacitor-Wrapper in [capacitor/](capacitor/) lädt die Produktions-PWA in eine native Android-WebView und ergänzt, was der Browser nicht kann: Bluetooth im Hintergrund, Widgets und Warnungen bei gesperrtem Bildschirm. Voraussetzungen: JDK 21, Android SDK, `adb` im Pfad.

### Build

```bash
npm run build:android          # Debug-APK
npm run build:android:release  # Release-APK (benötigt capacitor/android/keystore.properties)
```

Das Skript führt intern `npx cap sync android` und `./gradlew assembleDebug|assembleRelease` aus. Der fertige APK liegt anschließend unter:

- Debug: `capacitor/android/app/build/outputs/apk/debug/app-debug.apk`
- Release: `capacitor/android/app/build/outputs/apk/release/app-release.apk`

### Install via adb

Gerät per USB oder WLAN verbinden, dann:

```bash
npm run install:android          # baut Debug-APK und installiert via adb install -r
npm run install:android:release  # analog für Release-APK
```

Bei mehreren Geräten `adb -s <device-id> ...` verwenden. Logs live mitlesen: `adb logcat -s Capacitor:V chromium:V`.

### Release

Ein GitHub-Release baut und veröffentlicht die App automatisch im Play Store, sofern sich der native Teil geändert hat ([android-release.yml](.github/workflows/android-release.yml), [docs/releases.md](docs/releases.md)). Version und Build-Nummer kommen aus dem Tag und der Git-Historie.

Für einen eigenen signierten Build `capacitor/android/keystore.properties` anlegen (Keystore nicht ins Repo einchecken) und `npm run build:android:release` ausführen.

Die App lädt standardmäßig `https://einsatz.ffnd.at` (konfiguriert in [capacitor/capacitor.config.ts](capacitor/capacitor.config.ts)). Für Tests gegen eine andere URL die `server.url` dort anpassen und neu bauen — alternativ zur Laufzeit in den Einstellungen der App eine andere Adresse eintragen (lange auf das App-Icon tippen, „Einstellungen").

## iOS- und Uhr-App

```bash
npm run build:ios   # Debug-Build für den Simulator (Mac mit Xcode)
npm run test:ios    # Swift-Tests
```

Einrichtung und Status der iOS-App: [docs/ios-app.md](docs/ios-app.md), der Uhr-App: [docs/wear-os.md](docs/wear-os.md).

## Environment

Erforderliche Umgebungsvariablen (in `.env.local`):

- Firebase Konfiguration (`NEXT_PUBLIC_FIREBASE_*`)
- `NEXT_PUBLIC_FIRESTORE_DB` - `ffndev` für Entwicklung, leer für Produktion
- `NEXTAUTH_SECRET`, `NEXTAUTH_URL`
- `CRON_INVOKER_EMAILS` - Service Accounts, die zeitgesteuerte Endpunkte aufrufen dürfen; ohne die Variable wird jeder Aufruf abgelehnt

Weitere, optionale Variablen für MCP-Server, Sprachassistent und Atemschutz-Warnungen beschreibt der Abschnitt „Environment Configuration" in [CLAUDE.md](CLAUDE.md).

## Deploy to GCP

Ausgerollt wird mit Terraform (OpenTofu) aus [terraform/](terraform/), nicht mit `gcloud run deploy`. Der Workflow [cloud-run.yml](.github/workflows/cloud-run.yml) baut das Image und führt `tofu apply` aus: ein Push auf `main` geht nach dev, ein Release-Tag nach prod. Ablauf, Rollback und Projekt-Basis: [docs/deployment.md](docs/deployment.md).

Für Dateianhänge auf Firebase Storage muss der Standard-Bucket konfiguriert und die [CORS Policy](https://firebase.google.com/docs/storage/web/download-files?hl=en#download_data_directly_from_the_sdk) gesetzt werden:

```bash
gsutil cors set cors.json gs://<PROJECT-ID>.appspot.com/
```

## Importing Data

### Import über Admin-Oberfläche (empfohlen)

Der einfachste Weg ist der Import über die Admin-Oberfläche in der Web-App. Admins können dort direkt CSV-Dateien hochladen und importieren.

### Import via Kommandozeile

Alternativ können Daten via Skripte importiert werden. Diese benötigen die `GOOGLE_APPLICATION_CREDENTIALS` Umgebungsvariable:

```bash
export GOOGLE_APPLICATION_CREDENTIALS=$PWD/config/service_account.json
```

### Hydranten aus Burgenland GIS importieren

1. [Burgenland GIS](https://gis.bgld.gv.at/Datenerhebung/) öffnen und einloggen
2. Developer Tools öffnen und Network-Requests aufzeichnen
3. Nur einen Objekttyp auswählen (z.B. nur Hydranten)
4. Network-Requests als HAR-Datei exportieren

```bash
npm run extract hars/saugstelle.har ND    # HAR-Datei parsen
npm run import saugstelle output/wgs.csv  # CSV in Firestore importieren
```

## Clustering

### Funktionsweise

Die Hydrantenkarte verwendet Geohash-basiertes Clustering für effizientes Laden der Kartendaten:

- **Geohash-Präzision 6** (~1.2km × 0.6km Zellen) gruppiert geografisch nahe Objekte
- Cluster enthalten: Hydranten, Risikoobjekte, Gefahrobjekte, Löschteiche, Saugstellen
- Beim Laden der Karte werden nur Cluster im sichtbaren Bereich abgefragt
- Daten werden in der Firestore-Collection `clusters6` gespeichert

### Cluster aktualisieren

Nach dem Import neuer Daten müssen die Cluster neu berechnet werden.

**Über Admin-Oberfläche (empfohlen):**

1. Als Admin einloggen
2. Admin-Bereich → "Hydrant Clusters" Tab öffnen
3. "Update Clusters" klicken
4. Der Fortschritt wird in Echtzeit angezeigt

Die Admin-Oberfläche führt folgende Schritte aus:

1. Bestehende Cluster aus Firestore laden
2. Alle Collections abrufen (hydrant, risikoobjekt, gefahrobjekt, loeschteich, saugstelle)
3. Daten in Geohash-Cluster zusammenführen
4. Aktualisierte Cluster in Firestore speichern

**Via Kommandozeile:**

```bash
npm run clusterHydrants   # Geohashed Cluster aus CSV generieren
npm run updateClusters    # Cluster-Daten in Firestore aktualisieren
```

## Project Structure

```text
src/
├── app/           # Next.js App Router Seiten und API-Routes
├── components/    # React-Komponenten (Map/, firebase/, providers/, pages/, FirecallItems/)
├── hooks/         # Custom React Hooks
├── common/        # Gemeinsame Utilities und Typen
├── server/        # Server-seitige Utilities (Firebase Admin, Import/Export)
└── worker/        # Service Worker mit FCM-Integration
firebase/          # Firestore Rules und Indexes
capacitor/         # Android-, iOS- und Uhr-App
terraform/         # Infrastruktur und Deployment
messages/          # Übersetzungen (de, en)
content/docs/      # Benutzerdokumentation in der App
docs/              # Technische Hintergründe
```

## License

[GNU General Public License v3](LICENSE)
