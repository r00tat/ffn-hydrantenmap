# Uhr-App (Wear OS)

Die Uhr-App ist eine **Fernbedienung für die Android-App**: Sie zeigt den am
Handy gewählten Einsatz, die Messwerte und die Atemschutztrupps, steuert die
Aufzeichnung und nimmt Marker, Tagebucheinträge und Aufträge an den Assistenten
entgegen. Nur die GPS-Spur zeichnet die Uhr selbst auf. Mit einem iPhone funktioniert sie nicht:
Die Verbindung (Data Layer der Google Play-Dienste) gibt es dort nicht.

## Aufbau

| Ort | Inhalt |
| --- | --- |
| `capacitor/android/wear/` | App der Uhr (Kotlin, Compose) |
| `capacitor/android/wear-shared/` | Protokoll, Abtastregel und Modell der Trupps (dasselbe wie im Atemschutz-Widget), in beide Apps kompiliert |
| `…/einsatzkarte/wear/` | Handy: Anfragen der Uhr beantworten |
| `…/einsatzkarte/recording/` | Handy: eine Sicht auf die Aufzeichnung, egal welcher Service sie führt |
| `src/app/api/wear/` | Server: Trupp-Aktion ohne Seite und Assistent |
| `src/common/wearContext.ts`, `src/components/wear/` | Web: Kontext übergeben, Installationsknopf im Profil |

Beide Pakete brauchen **dieselbe App-ID und dieselbe Signatur**, sonst stellen
die Google Play-Dienste nichts zu. Die `versionCode` müssen sich unterscheiden:
Die Uhr bekommt den Wert des Handys plus 1.

Die Navigation (`SwipeDismissableNavHost`) behält die Ziele vom ersten Aufbau.
Werte, die ein Bildschirm zeigt, gehen deshalb über `rememberUpdatedState` hinein.
Als einfache Parameter bleiben sie auf dem Stand beim Start, und die Uhr zeigt
dauerhaft „Verbinde mit dem Handy …“. `WatchScreensTest` prüft das.

### Rundes Display

Google Play lehnt die Uhr-App ab, wenn der runde Rand Text oder Knöpfe abschneidet
([Wear App Quality](https://developer.android.com/docs/quality-guidelines/wear-app-quality)).
Das ist im Dezember 2026 mit der Druckeingabe passiert, einer einfachen Spalte mit
Knöpfen über die ganze Breite. Deshalb gilt:

- **Druckeingabe** (`PressureScreen`): feste Seite ohne Scrollen, der Hauptknopf ist
  ein `EdgeButton`. Weitere Knöpfe („Ohne Druck", „Trupp abmelden") stehen auf einer
  zweiten Seite darunter. Die Krone bleibt so frei für den Druck. Größere
  Systemschrift wächst hier nur so weit, wie das Display Platz hat.
- **Listen** immer über `WatchList`: Sie verkleinert Einträge zum Rand hin früher und
  stärker als die Vorgabe der Bibliothek, mit der volle Knöpfe noch überstehen.

`RoundDisplayTest` misst beides auf 192, 227 und 240 dp, auf Deutsch und Englisch, die
Druckeingabe auch mit größerer Schrift. Was er sieht, legt er als Bilder ab:
`WEAR_SCREENSHOTS=/tmp/uhr ./gradlew :wear:testDebugUnitTest --tests '*RoundDisplayTest*'`.
Ein neuer Bildschirm gehört in diesen Test. Kachel und Komplikationen prüft er nicht.

## Verbindung

Die Uhr fragt (`MessageClient.sendRequest`), das Handy antwortet
(`WearRequestService`). Solange die Uhr-App sichtbar ist, fragt sie alle 2 s nach
dem Zustand. Ist sie zu, schickt das Handy ihr den Stand nur bei Änderungen
(`WearStatePush`, ein Data Item ohne Messwerte) für Warnungen, Kachel und
Komplikationen. Der Service antwortet auch,
wenn die Handy-App geschlossen ist: Google startet dann den Prozess.

Marker, Tagebuch, Trupp-Aktionen und Assistent antworten mit `WearReply`. Dauert
es länger als 3 s, kommt „noch in Arbeit", und die Uhr schickt **dieselbe
Anfrage** noch einmal. Das Handy erkennt sie an der ID und führt sie nur einmal
aus (`WearJobs`). Deshalb schadet auch „Noch einmal" nach einem Fehler nicht, und
der diktierte Text geht nicht verloren.

Handy und Uhr werden getrennt aktualisiert. Deshalb gilt für `WearProtocol.kt`:
Unbekannte Felder und Werte werden ignoriert, neue Felder sind optional.

**Kein Messwert ist nie 0.** Veraltete Werte (Radiacode 10 s, Gas 15 s) schickt
das Handy gar nicht, die Uhr zeigt „Kein Messwert". Ohne Verbindung
verschwinden die Werte ganz, nur der Einsatz bleibt stehen.

## Was das Handy von der Seite wissen muss

Die Web-Seite kann schlafen, während die Uhr etwas startet. Sie übergibt deshalb
vorab (`WearContextSync`): gewählter Einsatz, Datenbank, Ersteller, Schreibrecht
und je Messgerät eine **Vorlage der Ebene**. Die Vorlage kommt aus denselben
Funktionen wie die Ebenen der Seite, damit Felder und Heatmap-Einstellungen nur
einmal definiert sind. Beim Abmelden wird der Kontext gelöscht.

Geschrieben wird mit der nativen Firebase-Anmeldung. Wer nicht mit Google
angemeldet ist, sieht auf der Uhr „Am Handy mit Google anmelden". Einen
Audit-Log-Eintrag gibt es für nativ angelegte Ebenen und Spuren nicht, wohl aber
für Marker und Tagebucheinträge.

## Radiacode und Gasmessung

Die Uhr startet sie nur, wenn das Gerät **bereits mit dem Handy verbunden** ist.
Die Punkte bekommen die Position des Handys. Die Abtastrate ist „normal".

Beide dürfen gleichzeitig aufzeichnen, eine GPS-Spur läuft nur allein
(`WearRules.isFree`). Pause und Stopp gelten für beide. Der Zustand nennt sie als Liste
`recordings`; das einzelne Feld `recording` bleibt für ältere Uhr-Apps. Auch
`recordingChanged` meldet der Seite eine Liste. Fehlt sie (ältere Handy-App), behält die
Seite eine laufende Gasmessung bei und bietet bei zwei Aufzeichnungen keine Pause an,
weil diese App nur einen Service pausieren würde.

Die Gasmessung braucht den Standort erst ab der Aufzeichnung. Android kann das
einem Service im Hintergrund verweigern; die Uhr meldet dann, dass man die App
am Handy öffnen soll.

## Pause

Pausieren geht auf der Uhr und auf der Karte (Knopf neben dem Aufnahme-Knopf).
In der Pause entsteht kein Punkt, auch nicht bei einem Gasalarm; Verbindung und
Anzeige laufen weiter. Eine GPS-Spur ist eine einzige Linie: Nach der Pause verbindet eine Gerade
das letzte mit dem nächsten Punkt, und die Länge zählt mit.

Zuständig ist das Plugin `Recording`. Ältere Android-Versionen und iOS kennen es
nicht; dort fehlt der Knopf, weil der native Service sonst weiter aufzeichnen
würde. Das Ereignis `recordingChanged` hält die Seite auf dem Stand, wenn die Uhr
etwas ändert.

## GPS-Spur der Uhr

Die Uhr zeichnet selbst auf, weil Android den Standort am Handy nicht aus dem
Hintergrund starten lässt. So geht es auch mit gesperrtem oder fehlendem Handy.

- Jeder Punkt liegt sofort in einer Datei auf der Uhr. Alle 10 s gehen offene
  Punkte in Paketen zu höchstens 200 ans Handy.
- Das Handy nennt den nächsten fehlenden Punkt. Ein Paket darf daher doppelt
  ankommen, und nach einem Datenverlust am Handy schickt die Uhr alles noch einmal.
- Das Handy hält die Spur ebenfalls als Datei und schreibt immer die ganze Linie.
  Aus Firestore liest es sie nicht zurück, das würde ohne Netz sekundenlang
  blockieren. Wer die Linie **während** der Aufzeichnung auf der Karte
  verschiebt, verliert die Änderung; Name und Farbe bleiben.
- Was beim Beenden offen ist, geht hinüber, sobald die Uhr-App wieder offen ist.
  Bis dahin zeigt sie die Zahl der offenen Punkte.
- Der Einsatz steht beim Start fest und wechselt nicht mit der Auswahl am Handy.
- Fixe mit mehr als 50 m Ungenauigkeit werden verworfen.

Endet der Prozess der Uhr-App (etwa bei leerem Akku), endet die Spur. Die Punkte bis dahin
bleiben erhalten.

## Atemschutz

Die Uhr zeigt den Stand des Atemschutz-Widgets
([startbildschirm.md](startbildschirm.md)). Damit er auch ohne abgelegtes Widget
kommt, zählt eine Uhr, die in den letzten 30 Tagen gefragt hat, bei der
Registrierung als Widget vom Typ `atemschutz` (`WidgetDevice.hasWatch`).

**„Stand hh:mm"** ist die Zeit der letzten Änderung an den Trupps oder des letzten
Aktualisierens, nicht der letzten Verbindung, und bleibt deshalb ohne Meldung stehen. **„Aktualisieren"** darunter holt den
Stand über das Handy vom Server (`POST /api/wear/teams`), nie von der Seite: Eine
eingeschlafene Seite würde einen alten Stand bestätigen. Das braucht Netz am Handy. Kommt
während der Abfrage ein anderer Stand an, bleibt dieser (`saveRefreshed`). Lesen genügt,
auch Gäste ohne Schreibrecht können aktualisieren.

Der Eintrag „Atemschutz" ist bei gewähltem Einsatz immer da. Von dort geht der ganze
Ablauf, auch **ohne Namen**:

![Ablauf eines Trupps](../public/docs-assets/diagrams/atemschutz-ablauf-de.png)

1. **Neuer Trupp**: ein Tipp, keine Eingabe. Er heißt „Trupp 1", „Trupp 2" … nach der
   höchsten Nummer im Einsatz (`nextTruppName`). Feuerwehr und Mitglieder bleiben leer
   und lassen sich auf der Seite nachtragen („Überwachung bearbeiten"); ohne Feuerwehr lautet auch dort und im
   Tagebuch der Name nur „Trupp 1".
2. **Bereit**: Druck mit − und + oder der Krone, dann „Starten". Hier stehen
   300 bar vor und werden so gespeichert, wie sie angezeigt sind.
3. **Im Einsatz**: geschätzter Druck, Zeit im Einsatz, Restzeit; Knöpfe für
   Druckabfrage, Ziel erreicht, Rückmarsch, Pause und „Einsatz beenden" (`stepsFor`). Jeder öffnet
   einen Bildschirm zum Bestätigen, damit ein Fehltipp nichts meldet.
4. **Einsatz beendet**: „Einsatz beenden" führt zurück zur Liste. Erst wenn sich der
   Trupp neu ausgerüstet hat, öffnet man ihn und tippt „Wieder einsatzbereit"; er
   steht dann als neue Zeile bei 2. Stattdessen geht „An den ASSP übergeben" (Trupp
   bleibt verfügbar, `assp`) oder „Trupp abmelden" (nicht mehr verfügbar, `beenden`),
   beides auch bei einem wartenden Trupp. Ob der schon am ASSP ist, sagt `atAssp`. Während einer **Pause** steht „Fortsetzen" an erster Stelle.

Dazu gilt:

- **Alle Schritte** gehen als derselbe Auftrag wie vom Widget an die Web-Seite; das
  geht auch ohne Netz. Antwortet sie nicht binnen 4 s, führt der Server ihn aus
  (`POST /api/wear/trupp`, `runTruppAction`), samt Tagebuch, Warnung und
  Widget-Nachricht. Kommt die Seite doch noch zum Zug, erkennt sie eine
  Meldung am gleichen Zeitpunkt (`hasReportAt`) und einen neuen Trupp an seiner
  ID, denn die **ID der Anfrage ist die Dokument-ID**; bei den anderen Schritten passt
  der Status nicht mehr.
- **Nach dem Speichern** zeigt die Uhr das Ergebnis selbst, bis das Handy etwas Neues
  meldet (`TeamChange`). Sonst stünde derselbe Knopf noch einige Sekunden da und würde
  ein zweites Mal gedrückt. Die Zeit bis zum Rückmarsch kommt erst vom Handy.
- **Jede Meldung mit Druck beginnt mit dem geschätzten Druck** (`suggestedDruck`, auf 10 bar
  abgerundet, als „geschätzt" beschriftet); „Speichern" bestätigt ihn.
  Bei Ziel erreicht, Pause, Fortsetzen, Rückmarsch und Einsatz beenden gibt es einen Wisch weiter unten
  „Ohne Druck", sonst würde die Schätzung als Messung gespeichert, wenn der Trupp keinen
  Druck nennt. Ohne Schätzung ist das Feld leer und mit
  „optional" beschriftet.
- **Zeitpunkt** einer Meldung ist das Öffnen der Eingabe, wie beim Widget; beim Start der
  Tipp auf den Knopf.
- **Am Rückmarsch** gibt es keine Pause: Der Stand des Widgets sagt dann nicht, ob eine
  läuft.
- **Warnungen auf der Uhr** vibrieren, wenn ein Trupp gelb, rot oder überfällig wird, auch
  ohne Verbindung zum Handy. Sie gehen von selbst an, wenn man den ersten Trupp auf
  der Uhr startet; wer den Schalter schon einmal benutzt hat, behält seine Wahl. Weil Wear OS
  auch die Warnung des Handys anzeigt, kann sie doppelt kommen. An die Druckabfrage nach
  einem Drittel erinnert nur das Handy. Der Wecker
  ist nicht minutengenau: Exakte Wecker erlaubt Google Play nur Uhr- und
  Kalender-Apps. Sie **ersetzen die Überwachung nicht**. Ein angetretener
  Rückzug beendet sie, eine Pause hält sie an.

## Marker und Tagebuch

Der Text kommt von der Spracheingabe der Uhr, die Position vom GPS der Uhr (höchstens
50 m ungenau, sonst wird nichts gesetzt). Geschrieben wird **am Handy** und
nicht über den Server: So geht es auch ohne Netz, wie bei der Spur. Die ID der Anfrage
ist die Dokument-ID, der Eintrag im Audit-Log kommt im selben Batch. Hat das
Handy inzwischen einen anderen Einsatz gewählt, wird abgelehnt.

## Assistent

Die Uhr erkennt den Text, das Handy schickt ihn an `POST /api/wear/assistant`.
Dort laufen Prompt, Werkzeuge und Handler des Browsers
([ai-sprachassistent.md](ai-sprachassistent.md)) mit den Abhängigkeiten des
MCP-Servers und der Position der Uhr. Die Antwort wird angezeigt und vorgelesen.
Die letzten fünf Wechsel gehen für Rückfragen mit.

- Braucht Netz am Handy, das Modul `ki` und Schreibrecht; zählt zum selben
  Tageskontingent wie das Live-Gespräch.
- Nicht dabei: Fahrtenbuch, Trupps ändern, Löschleitung und Gedächtnis. Sie
  hängen an der Seite oder ihrem Gerät.
- Kein Live-Gespräch: Der Ton müsste laufend über Bluetooth und das Handy laufen.
- Was er anlegt, trägt die Herkunft „Uhr-Assistent".

## Kachel und Zifferblatt

- **Kachel** „Einsatz": Name, nächster Rückzug als **Uhrzeit** (eine Dauer wäre
  veraltet, bis jemand hinsieht) und Knöpfe für Assistent, Marker und Atemschutz.
- **Kachel** „Atemschutzüberwachung" (`TeamsTile`): die zwei dringendsten Trupps mit Status
  oder Uhrzeit des Rückmarschs; ein Tipp öffnet den Trupp. Angelegt wird erst in der
  App, damit ein Wischer keinen Trupp erzeugt.
- **Komplikation** „Einsatz und Restzeit": Countdown bis zum nächsten Rückzug,
  danach „+" und die Zeit darüber; ohne Trupp die Zeit seit der Alarmierung. Das
  Zifferblatt zählt selbst.
- **Komplikationen** „Assistent", „Marker setzen" und „Atemschutzüberwachung" öffnen die Funktion direkt.

Alle starten `MainActivity` mit dem Extra `start` (`StartAction`).

## Installieren

Es gibt **einen** Eintrag im Play Store. Die Uhr bekommt die App nicht
automatisch mit: Der Knopf „Auf der Uhr installieren" im Profil öffnet den Play
Store auf der Uhr, dort tippt man auf „Installieren". Der Abschnitt „Uhr" im
Profil der Android-App nennt je nach Stand den nächsten Schritt (keine Uhr, App
fehlt, verbunden) und prüft beim Zurückkehren in die App oder über „Erneut
prüfen" neu.

Die Uhr erklärt ebenso, was fehlt (`setupHelp`): kein Handy in Reichweite, App am
Handy fehlt oder ist zu alt, keine Antwort, nicht angemeldet, kein Einsatz. „Erneut
versuchen" fragt sofort, sonst geschieht das alle 2 s. Fehlt die App am Handy,
öffnet ein Knopf dort den Play Store. Ob sie fehlt, erkennt die Uhr an der
Capability `einsatzkarte_phone`.

Lokal: `./gradlew :wear:assembleDebug` und das APK mit `adb` auf die Uhr. Beide
Apps müssen mit demselben Schlüssel signiert sein, also beide Debug-Builds vom
selben Rechner.

## Veröffentlichen

`android-release.yml` baut beide Pakete. Die Uhr-App lädt es nur hoch, wenn die
Repository-Variable `WEAR_RELEASE_ENABLED` auf `true` steht. Dann geht sie bei einem
Push auf main in den internen Test und **mit dem nächsten GitHub-Release auch in
die Produktion**, jeweils nur bei Änderungen unter `capacitor/`
([releases.md](releases.md)).

Wear OS lässt sich in der Play Console erst aktivieren, wenn ein Uhr-Paket in
einem Testkanal liegt. Das erste Paket wird deshalb von Hand hochgeladen:

1. Erweiterte Einstellungen → Formfaktoren → Wear OS hinzufügen
2. Screenshots der Uhr hochladen; Wear OS, Kachel und Komplikationen in der
   Beschreibung erwähnen
3. Tester für den internen Test des Formfaktors eintragen und dort das signierte
   Uhr-Paket hochladen
4. Wear OS aktivieren und der Richtlinie zustimmen, damit Google die App prüft

Die Kanäle der Uhr beginnen in der API mit `wear:`. Ein unbekannter Kanal lässt
den **ganzen** Upload scheitern, auch den der Handy-App: `wear:qa`, der
dokumentierte Name des internen Tests, wurde mit „Track not found" abgelehnt.
Der Workflow fragt deshalb die vorhandenen Kanäle ab, schreibt sie ins Log und
nimmt `wear:internal` oder `wear:qa`. Fehlt der Kanal, erscheint eine Warnung, und
nur die Handy-App geht hinaus.

## Offen

Mit einer echten Uhr zu prüfen:

- Antwort bei gesperrtem Handy und geschlossener App
- Start der Gasmessung bei gesperrtem Handy
- GPS der Uhr mit ausgeschaltetem Display, Genauigkeit und Akkuverbrauch
- Installationsknopf und erster Upload über die Formfaktor-Kanäle
- Kachel und Komplikationen auf runden Displays (Bildschirme: `RoundDisplayTest`)
- Spracheingabe und Vorlesen, der Assistent mit echtem Modell
- Krone für den Druck, Kachel „Atemschutzüberwachung"
- Trupp anlegen und führen bei offener, schlafender und geschlossener Handy-App
- Verspätung der Warnungen bei ruhender Uhr
