# Monitor im BlaulichtSMS-Dashboard und Einteilung am Tablet

Im Feuerwehrhaus hängen Bildschirme mit dem BlaulichtSMS-Dashboard (Raspberry
Pi, Chromium im Kiosk-Modus). Das Dashboard kann eine Webseite per iframe
einbinden; dort läuft die Einsatzkarte über einen **Monitor-Link**
`/monitor/<token>`. Das Ruhe- und das Einsatz-Layout des Dashboards bekommen
je einen eigenen Link mit eigener Konfiguration, etwa „Karte" im einen und
„Einsatz und Mannschaft" im anderen.

Gefüttert wird die Detailansicht von der **Fahrzeugeinteilung** auf einem
Tablet in der Halle (Abschnitt „Einteilung" der normalen App, angemeldet wie
jedes andere Gerät).

## Verwaltung

Unter `/groups/<groupId>/monitor`: im Menü „Gruppenverwaltung → Monitore"
(führt in die Heimatgruppe, sonst in die erste Gruppe mit `gruppe.manage`)
und über den Reiter „Monitor" auf der Gruppenseite. Oben rechts schaltet ein
Umschalter wie auf den anderen Gruppenseiten zwischen den Gruppen mit
`gruppe.manage` um; er navigiert, weil die Gruppe im Pfad steht.
Recht: `gruppe.manage` — wer die Gruppe einrichtet, richtet auch die
Bildschirme ein. Je Link: Name, Ansicht und Konfiguration, aktiv/deaktiviert,
zuletzt abgerufen. Den Link trägt man im BlaulichtSMS-Dashboard als Webseite
ein.

## Ablage

`monitorLink/{token}` — der Token (24 Zufallsbytes, base64url, wie beim
Fahrtenbuch-Freigabelink) ist die Dokument-ID und das ganze Geheimnis. Die
Firestore-Regeln sperren die Sammlung; nur Server Actions lesen und schreiben
sie ([monitorLinks.ts](../src/app/actions/monitorLinks.ts),
[monitorSession.ts](../src/server/monitor/monitorSession.ts)).

| Feld | Bedeutung |
| --- | --- |
| `groupId`, `name` | Gruppe und Anzeigename |
| `config` | Ansicht und Darstellung, siehe unten. Wird beim Lesen und Schreiben durch `normalizeMonitorConfig` geschickt |
| `disabled` | Link stillgelegt |
| `monitorUid` | Firebase-Benutzer des Monitors |
| `grantedFirecallId`, `grantedUntil` | Für welchen Einsatz und bis wann der Monitor-Benutzer gerade freigeschaltet ist |
| `lastSeenAt` | Letzter Abruf, höchstens alle 5 Minuten geschrieben |
| `route` | Zwischenspeicher der Anfahrt (Punkte als Objekte — Firestore kennt keine verschachtelten Arrays) |

Die Konfiguration ([monitorLink.ts](../src/common/monitorLink.ts)):

- `view`: `map` (Karte) oder `details` (Einsatz und Mannschaft).
- `map`: Hintergrundkarte, Ebenen der App (Einsatz samt seinen Ebenen,
  Einsatzorte, Hydranten, Saugstellen, Risiko- und Gefahrenobjekte, eigene
  Kartenebenen des Einsatzes, Live-Standorte, Anfahrt, Pegelstände,
  Wetterstationen, Stromausfälle, Verkehrsmeldungen, Höhenlinien,
  Streckenkilometer), zusätzliche WMS-Ebenen (auch der Luftraum von Austro
  Control), Zoomstufe, „einpassen".
- `details`: Abschnitte in gewählter Reihenfolge — Einsatzdaten und
  Einsatzorte, Mannschaft je Fahrzeug, Fahrzeuge mit Zeiten.
- `display`: Farbschema hell, dunkel oder `system` (folgt
  `prefers-color-scheme` des Browsers, der den Monitor anzeigt), Schriftgröße, wie lange ein Einsatz als aktuell
  gilt (Vorgabe 12 Stunden), Kopfleiste ein oder aus (`showHeader`, Vorgabe
  an) und Sprache (`language`: `auto` wie der Browser, sonst `de` oder `en`).

Die **Sprache** hängt am Link und nicht am Browser, weil der Bildschirm im
Feuerwehrhaus oft ein Gerät mit englischem System ist und niemand daran
Einstellungen ändert. Der Monitor hat keine Anmeldung und damit keine
Benutzersprache; `MonitorPage` legt deshalb einen eigenen `IntlClientProvider`
mit der Sprache des Links um den Inhalt. Bis die Sitzung geladen ist,
spricht er die des Browsers. Eine Änderung greift beim nächsten Abruf der
Sitzung, ohne neues Laden.

Die erlaubten Kartenschlüssel stehen als Liste in `monitorLink.ts`, weil die
Server Action `tiles.ts` (Leaflet) nicht laden kann;
`monitorLink.tiles.test.ts` prüft, dass es sie dort gibt.

## Warum ein Nur-Lese-Gast und kein eigenes Recht

Der Monitor ist ein **eigener Firebase-Benutzer** ohne E-Mail und ohne Gruppe,
der für den aktuellen Einsatz als **Nur-Lese-Gast** freigeschaltet wird —
dieselben Felder und Claims wie ein Einsatz-Gast mit Leselink (Benutzerdokument
`firecall`, `firecallWrite: false`, `firecallExpiresAt`, dazu dieselben Claims). Damit gelten die bestehenden
Firestore-Regeln unverändert; es gibt keine Monitor-Regel, die man falsch
schreiben könnte, und kein Gruppenrecht, das ein Bildschirm an der Wand
bekäme. Ohne aktuellen Einsatz fallen die Einsatz-Felder weg: Der Monitor
liest dann nur, was jeder angemeldete Benutzer liest (Hydranten, Objekte) —
genug für die Ruheansicht.

Der Monitor-Benutzer trägt `monitorLinkId` am Benutzerdokument. Daran lässt
`listFirecallShareLinks` ihn aus der Liste der Einsatz-Gäste weg.

Deaktivieren sperrt auch den Auth-Benutzer (`disabled`, Refresh-Tokens
widerrufen) und setzt `authorized: false`; ein laufender Monitor verliert den
Zugang mit dem nächsten Token-Refresh, spätestens nach einer Stunde, und der
nächste Abruf meldet „deaktiviert". Löschen entfernt Link, Benutzerdokument
und Auth-Benutzer.

## Sitzung

`openMonitorSession(token, wantToken)` läuft **ohne NextAuth-Guard**: Im
iframe einer fremden Seite schickt der Browser unser Sitzungs-Cookie
(`SameSite=Lax`) nicht mit. Der Token ist der Ausweis. Ablauf je Abruf (alle
30 Sekunden):

1. Link lesen, deaktiviert → Abbruch.
2. Die letzten 10 Einsätze der Gruppe lesen, den neuesten nicht gelöschten
   im Zeitfenster `maxAgeHours` nehmen (`pickCurrentFirecall`).
3. Nur wenn sich der Einsatz geändert hat oder der Zugang in unter einer
   Stunde abläuft: Benutzerdokument und Claims schreiben (Zugang 2 Stunden).
   Sonst kostet ein Abruf einen Lesevorgang am Link, eine Einsatzabfrage und
   das Gruppendokument (Standort).
4. Custom Token nur auf Anforderung prägen — der Client fordert es an, wenn
   sich der Einsatz geändert hat oder das letzte älter als 45 Minuten ist.

Im Browser ([useMonitorSession.ts](../src/components/monitor/useMonitorSession.ts))
entscheidet `monitorAuthMode`, mit welchem Konto gelesen wird:

- Niemand oder ein Gast angemeldet → als Monitor anmelden.
- Ein Mitglied der Gruppe oder ein Admin öffnet den Link (Vorschau aus der
  Verwaltung) → mit dessen Konto lesen, **nicht** abmelden. Sonst wäre nach
  einer Vorschau die eigene Anmeldung weg.
- Ein Mitglied einer anderen Gruppe → Hinweis auf ein privates Fenster.

Nach einem Wechsel des Einsatzes meldet sich der Monitor neu an und baut
Karte bzw. Detailansicht mit `key` frisch auf, sonst liefen die Listener
gegen einen Claim, der nicht mehr gilt.

## Einbetten: `frame-ancestors`

Alle Seiten senden `X-Frame-Options: DENY`, außer `/monitor/*`: Dort steht
`Content-Security-Policy: frame-ancestors 'self' https://*.blaulichtsms.net`
([next.config.js](../next.config.js)). Bewusst die ganze Domain von BlaulichtSMS
und nicht einzelne Adressen, damit ein Umzug des Dashboards innerhalb der Domain
die Monitore nicht mehr abschaltet; der Platzhalter gilt für beliebig viele
Ebenen. Ganz offen (`*`) bleibt es nicht: Sonst könnte jede fremde Seite einen
Monitor einbetten, deren Betreiber den Link kennt. Nur die CSP kann eine fremde Origin
erlauben. Eine andere Liste kommt über `MONITOR_FRAME_ANCESTORS` (durch Leerzeichen
oder Kommas getrennt, nur `https://`-Origins); `headers()` wird **beim Build** ausgewertet,
die Variable muss also zum Build gesetzt sein.

**Fehlerbild einer fehlenden Adresse:** Statt des Monitors steht im Dashboard
die graue Fehlerseite von Chromium, „einsatz.ffnd.at hat die Verbindung
abgelehnt". Das sieht wie ein Absturz aus, und ein Neustart ändert nichts. So
geschehen im Dezember 2026, als der Raspberry Pi auf das Dashboard v4
(`v4.dashboard.prod.blaulichtsms.net`) umgestellt wurde. Der Grund steht nur
in der Konsole des Browsers („Refused to frame …"), nicht in den Logs des
Raspberry Pi: Dessen Überwachung prüft das Dashboard, nicht die eingebettete
Seite. Eine Fehlerseite im iframe lädt sich nicht selbst neu; nach dem Ausrollen
der Korrektur muss das Dashboard einmal neu geladen werden.

Die Seite ist eine öffentliche Route (`PUBLIC_ROUTE_PREFIXES`), steht nicht in
der App-Shell und hat im Service Worker eine `NetworkOnly`-Regel: Ein
deaktivierter Link soll nicht aus dem Cache weiterlaufen.

**Referrer-Policy `strict-origin`**, nicht `no-referrer`: Der Token steht im
Pfad und darf nicht an Kachel- und Datendienste gehen, deshalb nur die Origin.
Ganz ohne Referer lehnt `tile.openstreetmap.org` jede Kachel mit 403 ab
(„App is not following the tile usage policy"); auffällig wird das erst ohne
Browser-Cache, etwa im Inkognito-Fenster.

## Aussehen

Der Monitor steht als Kachel im BlaulichtSMS-Dashboard neben dessen eigenen
Kacheln (letzter Alarm, Rückmeldungen, Termine). Er übernimmt deshalb deren
Bauweise: Hintergrund `#ededed` bzw. `#252b46` im dunklen Schema,
abgerundete Kacheln mit Schatten, Kacheltitel in normaler Schrift über einer
Trennlinie ([MonitorPanel.tsx](../src/components/monitor/MonitorPanel.tsx)).
Die Kopfleiste ist die der App — blau mit roter Unterkante, Logo,
„Einsatzkarte" und dahinter der Einsatzname —, damit klar ist, woher die
Kachel kommt; die Uhr zeigt wie bei BlaulichtSMS Zeit und Datum. Hat die
Kachel im Dashboard schon Titel und Uhr, lässt sie sich am Link ausblenden;
der Hinweis der Vorschau steht dann ebenfalls nicht da.

Fettdruck ist sparsam: Namen halbfett, alles andere normal. Ausnahme sind die
Fahrzeuge über der Mannschaft: Sie sehen aus wie in der Fahrzeugeinteilung —
fett in der Primärfarbe mit kräftiger Linie darunter, „ohne Fahrzeug“ grau mit
neutraler Linie —, damit sich die Gruppen an der Wand auf einen Blick trennen
und beide Ansichten gleich aussehen.
Die Kennzeichen der Qualifikationen sind eckig und ohne Fettdruck wie bei
BlaulichtSMS; die Farbe trägt die Information.

In der Detailansicht bekommt die Mannschaft eine eigene, doppelt so breite
Spalte — bei einem großen Einsatz sind es 25 Personen und mehr. Einsatz und
Fahrzeuge stehen daneben untereinander. Jede Person ist eine Karte wie eine
Rückmeldung bei BlaulichtSMS: Rand links grün für eine Person aus der
Alarmierung, grau für einen Handeintrag; vor dem Namen die Funktion (GK
grün, MA blau, ATS gelb, bei FM freier Platz), darunter die Qualifikationen.
Rechts neben dem Namen steht die erwartete Ankunft, unter den Qualifikationen
die Nachricht aus der Zusage (docs/einteilung-vorschlag.md, „Nachricht und
Ankunftszeit der Zusage"), auch wenn die Qualifikationen ausgeblendet sind.
Über den Fahrzeugen steht die Funktionsübersicht wie im BlaulichtSMS-Dashboard:
je Qualifikation ein Kennzeichen mit der Anzahl der Personen („ATS 6"),
gezählt über alle Personen der Mannschaft, Zusagen wie Handeinträge, je
Person und Kürzel einmal (`countQualifications`).
Die Einsatz-Kachel zeigt den Namen nicht noch einmal, sondern wie die
Alarm-Kachel nur Zeit, Alarmtext und Einsatzorte.

## Karte

[MonitorMap.tsx](../src/components/monitor/MonitorMap.tsx) verwendet die
Ebenen der App (`FirecallLayer`, `LocationsLayer`, `Clusters`,
`LiveLocationLayer`) in einem eigenen `MapContainer` ohne Bedienung. Die
Ebenen hängen an `LayersControl.Overlay`; das Bedienfeld wird per CSS
ausgeblendet. Der Einsatz-Kontext kommt aus `MonitorFirecallProvider` (fester
Einsatz, Editor-Kontext schreibgeschützt — die Vorgabe des Kontexts wäre
bearbeitbar).

Ausschnitt: ohne Einsatz der Standort der Gruppe, mit Einsatz der Einsatzort
mit fester Zoomstufe oder alles eingepasst. Neu eingepasst wird nur, wenn sich die
Zahl der Punkte ändert, sonst spränge die Karte bei jeder Bewegung eines
Live-Standorts.

Die **Anfahrt** routet die Routes API (`DRIVE`) vom Standort der Gruppe
(`Group.standort`, wie beim Fahrtenbuch) zum Einsatzort. Die Geometrie liegt
am Link, zusammen mit Ziel und Start — ohne Zwischenspeicher wäre das je
Bildschirm ein Aufruf alle 30 Sekunden. Fällt das Routing aus, zeichnet der
Monitor die Luftlinie gestrichelt.

### Daten-Ebenen der Hauptkarte

Pegelstände, Wetterstationen, Stromausfälle, Verkehrsmeldungen, Höhenlinien
und Streckenkilometer laden ihre Daten erst, wenn sie auf der Karte liegen.
Bis zum Monitor erkannten sie das am `overlayadd` der Karte. Das feuert für
eine von Anfang an eingeschaltete Ebene nie: react-leaflet legt eine
`checked`-Ebene auf die Karte, **bevor** es sie im Layer-Control einträgt,
und das Control bemerkt nur Änderungen an Ebenen, die es schon kennt. Auf dem
Monitor, wo die Ebenen fest eingeschaltet sind, blieben sie leer. Deshalb
hören sie jetzt auf `add`/`remove` an ihrer eigenen `LayerGroup`
([useOverlayVisible.ts](../src/components/Map/layers/useOverlayVisible.ts)) —
das trifft beide Fälle.

Stromausfälle, Pegelstände und Verkehrsmeldungen kommen über Server Actions
mit `actionUserRequired`, und eine NextAuth-Sitzung hat der Monitor im iframe
nicht. Jede dieser Actions hat eine Schwester `…ForMonitor(token, …)`, die
statt der Sitzung den Link prüft (`monitorOverlayAllowed`: Link vorhanden,
nicht deaktiviert, **und** die Ebene ist in seiner Konfiguration
eingeschaltet). Welche Variante eine Ebene ruft, entscheidet der Kontext
[LayerDataSource.tsx](../src/components/Map/layers/LayerDataSource.tsx):
in der App die Actions mit Sitzung, im `MonitorMap` die mit Token.
Wetterstationen, Streckenkilometer und Höhenlinien lesen öffentliche Quellen,
die Pegel-Stammdaten (`pegelstand_stations`) und die Kartenebenen des
Einsatzes (`call/{id}/mapLayer`) erlauben die Firestore-Regeln dem
Nur-Lese-Gast ohnehin.

Die Kartenebenen des Einsatzes erscheinen wie in der App nur, wenn sie
dort als „Standardmäßig aktiv" (`enabled`) markiert sind.

## Einteilung am Tablet

[CrewDispatch.tsx](../src/components/pages/CrewDispatch.tsx), Abschnitt
`einteilung` eines Einsatzes. Schreibt dieselben Daten wie das
Besatzungs-Board der Einsatzübersicht — Zuordnungen in `call/{id}/crew`,
Fahrzeuge als Elemente — und nimmt wie dieses die Zusagen aus BlaulichtSMS
in die Mannschaft auf.

Zu finden im Menü unter **Lageführung → Einteilung** und über den Knopf
„Einteilung" im Besatzungs-Board der Einsatzübersicht. Für das Tablet taugt
`/einteilung` ohne Einsatz-ID als fester Link: Die Seite folgt dann laufend
dem neuesten Einsatz der Gruppen des Kontos (`useLastFirecall`), ein neuer
Alarm erscheint ohne Neuladen. Wer auf dem Gerät in der App einen anderen
Einsatz öffnet, bleibt bis zum Neuladen bei diesem. Die Schaltflächen sind
am großen Bildschirm 64 px hoch statt der üblichen 48 px Mindestgröße: In der
Halle wird im Stehen, oft mit Handschuhen getippt.

**Direkt in die Einteilung starten.** Ein Link, den Chrome mit „Zum
Startbildschirm hinzufügen" anlegt, führt nicht auf `/einteilung`: Die Seite
ist installierbar, Chrome macht daraus die installierte Web-App, und die
startet immer mit `start_url` (`/`). Deshalb gibt es den Einstieg als
**App-Shortcut**, in beiden Apps gleich zu bedienen: lange auf das App-Icon
tippen, „Einteilung" wählen oder auf den Startbildschirm ziehen, dann liegt
dort ein eigenes Icon.

- Web-App: `shortcuts` im Manifest ([manifest.ts](../src/app/manifest.ts)).
  Eine schon installierte Web-App übernimmt neue Shortcuts erst, wenn Chrome
  das Manifest neu einliest (das dauert bis zu einem Tag) oder nach
  einer Neuinstallation.
- Android-App: statischer Shortcut in
  [shortcuts.xml](../capacitor/android/app/src/main/res/xml/shortcuts.xml).
  Er trägt nur den Pfad als Extra, nicht die ganze Adresse, damit er auch
  einer in den Einstellungen überschriebenen Server-URL folgt.
  `MainActivity.openStartPath` hängt ihn an den Ursprung der Server-URL
  ([StartPath.java](../capacitor/android/app/src/main/java/at/ffnd/einsatzkarte/StartPath.java))
  und lädt die Seite nach dem Start. Läuft die App schon, kommt der Aufruf
  über `onNewIntent`.

Ein Android-Widget wäre für den Einstieg kein Gewinn gegenüber dem
Shortcut. Es lohnte sich erst, wenn es selbst etwas anzeigen soll, etwa den
laufenden Einsatz.

**Eingeteilt werden die Zusagen und wer nachgetragen wurde**
(`confirmedCrewAssignments` plus Handeinträge aus `visibleCrewAssignments`).
Absagen und zurückgezogene Zusagen stehen nicht da. Nachtragen geht über
„Person hinzufügen" oben — dieselbe Suche wie im Besatzungs-Board
(`CrewPersonSearch`): Alarm-Empfänger ohne Zusage, die Personenliste der
Gruppe oder ein frei getippter Name. Nachgetragene haben links einen grauen
Rand statt des grünen der Zusage. Ohne BlaulichtSMS-Alarm am Einsatz zeigt die
Seite einen Hinweis; eingeteilt wird dann nur, wer nachgetragen ist.

Grundlage ist die gespeicherte Besatzung, nicht der Alarm: BlaulichtSMS
liefert nur aktuelle Alarme, ein älterer fehlt in der Antwort. Dann (und
solange die Alarme noch laden) gelten alle Einträge, die aus einem Alarm
übernommen wurden (`source: 'alarm'` oder ohne `source`), als Zusagen. Erst
mit geladenen Alarmen fällt heraus, wer seine Zusage zurückgezogen hat.

Zusagen kommen über Minuten herein, während schon eingeteilt wird. Die Seite
lädt die Alarme deshalb nach — in den ersten zehn Minuten nach dem Alarm alle
10 Sekunden, danach alle 30 (`useFirecallAlarms` mit `refreshMs` als Funktion,
`alarmRefreshMs`; siehe docs/einteilung-vorschlag.md, „Wie oft die Zusagen
kommen") — und gleicht die Besatzung ab, sobald sich die Menge der Zusagen
ändert (`confirmedRecipientsKey`), nicht bei jedem Abruf. Scheitert ein
Nachladen, bleibt der letzte Stand stehen, statt die Liste zu leeren.

- **Rechts die Fahrzeuge** aus dem Fahrzeugkatalog der Gruppe
  (`useKostenersatzVehicles`, dieselbe Quelle wie die Schnellauswahl). Antippen
  legt das Fahrzeug im Einsatz an, erneutes Antippen nimmt es heraus — ohne
  Besatzung sofort, sonst nach Rückfrage; die Besatzung bleibt dann ohne Fahrzeug im Einsatz. Unter dem Namen
  eines aktiven Fahrzeugs stehen klein die Zahl der Personen und GK, MA und
  ATS: besetzt in den Farben der Funktion, mehrfach besetzt mit Anzahl
  („2× ATS"), fehlend blass gestrichelt — fehlend nur, wenn das Fahrzeug die
  Funktion laut Einteilungsregel vorsieht (docs/einteilung-vorschlag.md,
  `vehicleFunktionen`). Ein Badge am Rand ragte über die
  Seite hinaus.
- **Links die Mannschaft**, nach Fahrzeug gruppiert (siehe „Ansicht nach
  Fahrzeug"), innerhalb der Gruppe Führung zuerst. Die Karten sehen aus wie die
  Rückmeldungen im BlaulichtSMS-Dashboard und am Monitor: Rand links grün
  (Zusage), grau (nachgetragen) oder blau (eingeteilt), davor das Kürzel der
  Funktion, darunter die Qualifikationen. Ohne Fahrzeug je aktivem Fahrzeug
  eine Schaltfläche; mit Fahrzeug der Fahrzeug-Chip mit X und die Funktionen.
  Ein Tipp auf den Chip oder das X nimmt das Fahrzeug wieder ab und setzt die
  Funktion auf FM zurück — sonst stünde jemand ohne Fahrzeug weiter als GK
  oder MA da und zählte im Vorschlag als fix eingeteilt. Eine eigene
  Schaltfläche in Tippgröße kostete bei vielen Personen eine Zeile. FM ist
  die Vorgabe und hat keinen Knopf: Ein zweiter Tipp auf die gewählte
  Funktion setzt darauf zurück. Funktionen und Fahrzeuge stehen in einem
  Raster, das mit der Karte mitgeht — in einer Zeile waren sie breiter als
  die Karte und schoben die Fahrzeugspalte über den Rand.
- **Ansicht nach Fahrzeug:** Die Karten stehen gruppiert wie am Monitor
  (`crewByVehicle`). Die frühere alphabetische Ansicht „Personen" samt
  Umschalter ist entfallen: In der Halle wurde nur nach Fahrzeug
  kontrolliert, und der Umschalter kostete Platz in der Filterzeile. Je
  aktivem Fahrzeug eine Überschrift mit Personenzahl und besetzten bzw.
  offenen Funktionen wie in der Fahrzeugspalte (`VehicleCrewSummary`; bei „ohne
  Fahrzeug" nur die Zahl), die Fahrzeuge in der
  Reihenfolge der Ausrückeordnung, darin Führung zuerst (EL, ZK, GK, MA, ATS,
  FM), am Ende „ohne Fahrzeug". Gedacht zum Kontrollieren, wer wo sitzt; die
  Karten bleiben bedienbar, springen beim Umteilen aber in ihre neue Gruppe.
  Die Überschrift ist groß und in der Primärfarbe mit Linie darunter, damit
  sich die Gruppen auf einen Blick trennen.
- **Überfülltes Fahrzeug:** Sitzen mehr Personen auf einem Fahrzeug, als es
  Sitzplätze hat (`vehicleSeats`: Zahl aus den Einteilungsregeln, sonst die
  Stärke am Fahrzeug), wird die Fahrzeugschaltfläche orange und zeigt
  „Personen/Plätze“; über der Einteilung steht ein Hinweis mit allen
  überfüllten Fahrzeugen, in der Fahrzeugansicht ein Chip an der Überschrift
  (`overfilledVehicles`). Bewusst **keine Sperre**: Beim Einteilen von Hand
  soll man erst zu viele setzen und danach umverteilen können. Ohne bekannte
  Sitzzahl gibt es keine Warnung.
- **Größe der Personenkarten je Gerät:** „−", Prozentzahl und „+" rechts in der
  Zeile der Filter, 70–160 % in Schritten von 10 %, ein Tipp auf die Zahl
  setzt auf 100 % zurück. Der Faktor liegt im localStorage
  (`crewDispatch.personScale`), weil jedes Tablet anders groß ist, und gilt je
  Browser. Er wirkt als CSS-`zoom` nur auf die Personenkarten, nicht auf Kopf
  und Fahrzeugspalte: Mit `zoom` wächst auch die Mindestbreite der Karten,
  größer heißt also weniger Spalten statt Überlauf.
- **Personal vor Fahrzeugen:** Bei einem größeren Einsatz sind es 25 Personen
  und mehr. Die Personen stehen deshalb als kompakte Karten in mehreren
  Spalten, die Fahrzeuge in einer schmalen Spalte rechts bzw. am Tablet im
  Hochformat als Leiste darüber.
- **Kompakter am Tablet:** Unter dem Breakpoint `xl` (1536 px) sind die
  Personenkarten kleiner (`CARD` in `CrewDispatch.tsx`): mindestens 20 statt
  26 rem breit, der Name 1,35 statt 1,6 rem, die Fahrzeugknöpfe 48 statt
  64 px hoch, die Funktionsknöpfe mindestens 2,75 statt 4,5 rem breit, damit
  alle Funktionen in einer Zeile stehen; mit `auto-fit` teilen sie sich die
  ganze Kartenbreite. Ein Tablet mit 1280 px Breite bekommt so drei Spalten statt
  zwei, und die Karten werden kürzer. Am großen Bildschirm war die Größe
  passend, deshalb bleibt sie dort; nicht unter 48 px, weil mit
  Handschuhen getippt wird.
- **Qualifikationen aus BlaulichtSMS** (BOT, RLF, TLF …) stehen in den dort
  gepflegten Farben an der Person (`CrewQualificationChips`). Sie werden beim
  Übernehmen der Zusagen am Besatzungseintrag gespeichert (`qualifications`)
  und bei jedem Abgleich nachgezogen (`planCrewSync`) — so zeigen Monitor
  und Einteilung sie auch nach Ablauf des Alarms. Der Monitor selbst lädt
  keine Alarme.
- **Filter nach Qualifikation** über der Mannschaft: je Kürzel, das unter den
  Zusagen vorkommt, ein Knopf in der Reihenfolge von BlaulichtSMS, mehrere
  zugleich wählbar (eine davon genügt). Wer keine der gewählten hat, wird
  blass und grau, bleibt aber an seinem Platz und bedienbar — Ausblenden
  oder Umsortieren ließe die Karten springen. Jeder Knopf nennt die Anzahl
  der Personen mit dieser Qualifikation, Zusagen wie von Hand Ergänzte — der
  Filter ist zugleich die Funktionsübersicht, eine zweite Zeile Kennzeichen
  wäre doppelt. Die Knöpfe haben eine Mindestbreite als Basis
  (`flex: 1 1 26rem`) statt `flex: 1`: Mit Basis 0 schrumpfte die Gruppe im
  Hochformat neben Ansicht, Größe und Löschen auf einen Knopf Breite, und
  alle standen untereinander. So rutschen die Bedienelemente in die nächste
  Zeile.
- **Nur eigene Fahrzeuge:** Spalte, Schaltflächen und Vorschlag kennen nur
  die Fahrzeuge der eigenen Feuerwehr (`isOwnVehicle`, wie die Gruppierung im
  Besatzungs-Board). Nachbarwehr, Rettung oder Polizei im Einsatz besetzt die
  eigene Mannschaft nicht. Ein von Hand angelegtes Fahrzeug ohne Feuerwehr und
  mit einem Namen außerhalb des Katalogs gilt dabei als fremd.
- Aufbauten und Anhänger nehmen keine Personen auf (`nimmtBesatzung`) und
  bekommen keine Schaltfläche.
- **Vorschlag:** Der Knopf „Vorschlag" besetzt die aktiven Fahrzeuge nach den
  Einteilungsregeln der Gruppe — erst die Funktionen, beim nächsten Druck die
  Sitzplätze — und lässt sich rückgängig machen. Regeln, Ränge und Algorithmus:
  [einteilung-vorschlag.md](einteilung-vorschlag.md).
- Schaltflächen mindestens 48 Pixel hoch, für Handschuhe und schnelles
  Antippen.

Die Monitor-Detailansicht gruppiert mit `crewByVehicle`: je Fahrzeug die
Mannschaft, Führung zuerst, auch leere Fahrzeuge — so sieht man an der Wand,
welches Fahrzeug noch besetzt werden muss. Die Fahrzeuge stehen in der Reihenfolge
der Ausrückeordnung, die die Einteilung am Einsatz ablegt (`dispatchOrder`,
siehe [einteilung-vorschlag.md](einteilung-vorschlag.md)); die übrigen und
ohne Ausrückeordnung alle wie im Besatzungs-Board, eigene vor fremden. Je Person eine kompakte Zeile
(`MonitorCrewList`): Funktion außer FM, Name, Qualifikationen. Am Link lassen
sich die Qualifikationen der Personen auf einem Fahrzeug ausblenden
(`details.hideCrewQualifications`, „Qualifikationen der eingeteilten Personen
ausblenden", im Dialog unter „Darstellung", liegt aber bei den Details, weil
es nur die Besatzung betrifft): Ist jemand eingeteilt, zählt am Monitor die
Funktion, die Karte wird einzeilig und es passen mehr Personen auf den Schirm.
Personen ohne Fahrzeug behalten ihre Qualifikationen, die helfen noch beim
Einteilen; die Zählung der Qualifikationen oben bleibt. Neben dem
Fahrzeugnamen stehen Personenzahl (mit Sitzplätzen, sofern bekannt) und
besetzte bzw. offene Funktionen wie in der Einteilung (`VehicleCrewSummary`).
Sitzplätze und ersetzte Funktionen (EL statt GK) stehen in den
Einteilungsregeln, die der Monitor nicht lesen darf; die Sitzung liefert nur
diesen Ausschnitt mit (`crewDisplay`, ohne Ränge und Namen). Die Anzeige
folgt Einsatz, Besatzung und Fahrzeugen über Firestore-Listener ohne
Neuladen; die Einstellungen des Links holt die Abfrage alle 30 Sekunden.

## Funktionen der Besatzung

[crewFunktionen.ts](../src/common/crewFunktionen.ts): Kürzel, Name, Farben
(Hintergrund, Schrift, Rahmen), Reihenfolge und Ausblenden der Funktionen —
je Gruppe in `groups/{groupId}/groupConfig/crewFunktionen`, eingestellt
im Reiter „Funktionen" der Seite `/ausrueckeordnung`. Dort und nicht auf der
Gruppenseite, weil die Funktionen zur Einteilung gehören: Die
Einteilungsregeln verweisen auf sie (Positionen, „ersetzt"). Deshalb gilt
auch dasselbe Recht `personal.manage` wie für die übrigen Reiter (früher
`gruppe.manage`, eigene Seite unter `/groups/<groupId>/funktionen`);
gespeichert wird über die Server Action `saveCrewFunktionen`, die die Liste
bereinigt. Lesen dürfen Mitglieder (Regel für `groupConfig`).
Die Reihenfolge ändert sich per Drag & Drop am Griff links (dnd-kit wie in
den Ranglisten der Einteilungsregeln; am Touchscreen kurz halten, damit
die Seite weiter scrollt) oder mit den Pfeilen.

Ohne Dokument gelten die Vorgaben: GK grün, MA blau, ATS gelb, ZK schwarz auf
weiß mit schwarzem Rahmen, EL `#e200ff` mit schwarzer Schrift, FM ohne
Kennzeichen.

- **Eine Quelle für alle Anzeigen:** Besatzungs-Board, Personenkarte,
  Fahrzeugdialog und -popup, Einteilung und Monitor lesen über
  `useCrewFunktionen` (Kontext, ohne Firebase) und zeichnen mit
  `CrewFunktionChip` bzw. `CrewFunktionSelect`. In der App setzt
  `FirecallProvider` die Funktionen der Gruppe des Einsatzes (ein Listener
  je Seite, `useGroupCrewFunktionen`). Der Monitor ist kein Mitglied und
  bekommt die Liste mit der Sitzung vom Server; ein Gast sieht die Vorgaben.
- **Grundfunktionen bleiben:** Ihre ID ist der ausgeschriebene Name, der
  schon in `call/{id}/crew` als `funktion` steht — alte Einträge bleiben
  gültig. Löschen geht nicht, nur Ausblenden: Maschinist (Fahrer im
  Fahrtenbuch) und Atemschutzträger (Zählung) werden im Code ausgewertet.
  Eine fehlende Grundfunktion hängt `resolveCrewFunktionen` wieder an.
- **Eigene Funktionen** bekommen eine ID `c-…`. Wird eine gelöscht, zeigt
  eine Person, die sie trägt, weiter ihren Wert statt still FM; Ausgeblendete
  bleiben bei Personen, die sie schon haben, auch in der Auswahl.

## Was fehlt

- Der Monitor zeigt die Besatzung ohne den Abgleich mit den Zusagen aus
  BlaulichtSMS (`visibleCrewAssignments` mit Alarmen): Dazu müsste die Sitzung
  die Alarme laden. Das BlaulichtSMS-Dashboard zeigt die Rückmeldungen ohnehin
  selbst.
- Ebenen eines Einsatzes lassen sich nicht einzeln wählen; es gilt ihre
  Sichtbarkeit (`defaultVisible`) wie in der App.
- BlaulichtSMS erlaubt je Dashboard-Benutzer nur **eine** Sitzung. Der
  Alarmabruf der Einsatzkarte (`fetchAlarms.ts`) meldet sich jedes Mal an —
  verwendet der Bildschirm denselben Dashboard-Benutzer, kann er
  herausfliegen. Für den Bildschirm einen eigenen Dashboard-Benutzer anlegen.
