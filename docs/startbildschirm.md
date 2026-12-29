# Startbildschirm: Shortcuts und Widgets der App

Die Android-App bietet drei Wege auf den Startbildschirm: App-Shortcuts (lange
auf das App-Icon tippen), das Widget „Schnellstart" und das Widget
„Einsatz-Status". Dazu kann eine Seite als eigenes Symbol angeheftet werden,
derzeit ein einzelnes Fahrzeug im Fahrtenbuch. Die installierte PWA hat
dieselben Ziele als Shortcuts im Web-Manifest.

## Ein Pfad, keine Adresse

Shortcut, Widget und angehefteter Shortcut geben der App nur einen **Pfad** mit,
im Extra `at.ffnd.einsatzkarte.START_PATH`. `MainActivity.openStartPath` hängt ihn
an die Server-URL (`StartPath`) und lädt die Seite. Die Server-URL kann in den
Einstellungen überschrieben sein (Dev-Server); eine feste Adresse im Shortcut
führte dann zur falschen Umgebung. Nur Pfade der eigenen Seite gelten; `//` und
`/\` wären im Browser eine fremde Adresse.

## Startaktionen: `?start=`

Manche Ziele sollen nicht nur eine Seite öffnen, sondern dort etwas auslösen:
`/map?start=assistant` startet den Sprach-Assistenten, `/tagebuch?start=diary`
öffnet einen neuen Tagebucheintrag (`src/common/launchAction.ts`).

`LaunchActions` liest den Parameter beim Mount, entfernt ihn sofort per
`history.replaceState` und hinterlegt einen Auftrag (`pendingRequest.ts`).
Warum er nicht in der Adresse bleibt:

- Ein Neuladen würde den Assistenten erneut starten.
- Die Einsatzseiten wechseln per `pushState` ohne Router, und eine Query schlösse
  diesen Weg aus (`canNavigateInPlace`, siehe [tastenkuerzel.md](tastenkuerzel.md)).

Den Auftrag holt ab, wer ihn ausführen kann, und zwar erst, wenn es geht:
`GlobalHotkeys` öffnet den Tagebuch-Dialog, sobald der Einsatz geladen ist und
geschrieben werden darf, wie beim Kürzel `T`. Beim Assistenten sind es zwei
Stufen, weil der Knopf nur im Bearbeitungsmodus gemountet ist: Die Karte holt
`assistantLaunchRequests` ab, schaltet den Modus ein und reicht an
`assistantStartRequests` weiter. Der Knopf startet dann mit einer Sekunde
Abstand, weil der Kartenkontext zu Beginn des Gesprächs hinausgeht
([ai-sprachassistent.md](ai-sprachassistent.md)) und die Elemente bis dahin
geladen sein sollen. Offline fällt der Start weg, statt später unvermittelt
loszulegen.

Ohne Fingertipp darf die Seite Ton abspielen und das Mikrofon öffnen, weil
Capacitor in der WebView `setMediaPlaybackRequiresUserGesture(false)` setzt.
Im Browser gilt das nicht. Dort kann der PWA-Shortcut zum Assistenten am
fehlenden Tippen scheitern, und es braucht einen Tipp auf den Knopf.

## Ein Katalog, drei Kopien

Die Ziele stehen in `src/common/launchTargets.ts`, in `res/xml/shortcuts.xml`
und in `homescreen/LaunchTarget.kt`. Android kann die TS-Datei nicht lesen, und
statische Shortcuts müssen im XML stehen, damit sie schon vor dem ersten Start
der App da sind. `launchTargets.test.ts` liest beide Android-Dateien und
vergleicht Kennung, Pfad und Reihenfolge.

Die Reihenfolge ist die Rangfolge. Die meisten Launcher zeigen beim langen
Tippen nur die ersten vier Shortcuts. Die **Einstellungen** stehen deshalb an
vierter Stelle, vor Einteilung, Fahrtenbuch und Lager: Sie sind der einzige Weg
zur Server-URL, solange die Seite nicht lädt, und `launchTargets.test.ts` hält
das fest. Die Ziele dahinter bleiben trotzdem im XML. Entfernt man einen
statischen Shortcut, deaktiviert Android die bereits angehefteten Icons dazu,
etwa „Einteilung" auf den Tablets.

## Schnellstart-Widget: das ganze Menü

Das Widget „Schnellstart" ist ein Symbol für ein frei gewähltes Ziel, gewählt
beim Ablegen (`QuickLaunchConfigActivity`) und je Widget-ID gespeichert. Zur
Wahl stehen oben die Startaktionen (Assistent, Tagebucheintrag) und darunter
**alle Menüpunkte** in den Abschnitten des Menüs.

Das Menü kommt aus der Web-App (`LaunchMenuSync`, `common/launchMenu.ts`),
nicht aus einem vierten Katalog. Nur die Web-App weiß, welche Punkte der
Benutzer sehen darf (`useDrawerItems`, `isVisible`) und in welcher Sprache.
Neue Menüpunkte erscheinen so ohne App-Update. Sie schickt das Menü bei jeder
Änderung über `HomeScreen.updateLaunchMenu`, die App legt es in den
SharedPreferences ab. Bis zum ersten angemeldeten Öffnen bietet die Auswahl
nur die festen Ziele aus `LaunchTarget.kt` und einen Hinweis.

- **Pfad:** der `href` des Menüpunkts ohne `/einsatz/<id>`, denn die Seiten
  folgen selbst dem aktuellen Einsatz (dem gewählten, sonst dem jüngsten). Die
  Karte öffnet `/map`. Wo der `href` nicht zur Seite des aktuellen Einsatzes
  führt, trägt der Menüpunkt `launchPath`: Details öffnen `/details`, Geräte im
  Einsatz `/einsatz-geraete` — deren `href` springt ohne Einsatz bewusst zur
  Einsatzwahl, und `/geraete` ist das Lager. Ein Test in
  `drawerItems.test.tsx` prüft, dass jeder Einsatzabschnitt so eine Seite hat.
  Es fehlen Aktionen ohne Seite (Feedback) und die Anmeldung.
- **Symbol:** die SVG-Pfaddaten des Material-Icons aus dem Menü. Die Web-App
  rendert die Symbole unsichtbar und liest die `d`-Attribute aus dem DOM.
  Android zeichnet sie mit `PathParser` als weißes Motiv im blauen Kreis
  (`LaunchIcons.kt`), wie die festen Shortcut-Symbole. Fehlt ein Pfad, gibt es
  ein Ersatzsymbol.
- **Gespeichert wird der ganze Punkt** (Name, Pfad, Symbol), nicht nur die
  Kennung. Das Widget muss auch ohne Menü zeichnen können. Kommt ein neues
  Menü, zieht `refreshFromMenu` Name und Symbol nach, etwa nach einem
  Sprachwechsel. Fehlt der Punkt im neuen Menü, bleibt das Widget, wie es ist;
  über das Recht entscheidet die Seite selbst.
- Die Kennungen tragen das Präfix `menu:`, damit `diary` (Startaktion) und
  `menu:diary` (Tagebuchseite) sich nicht ins Gehege kommen.

## Einsatz-Status

Das Widget zeigt den **jüngsten** Einsatz der eigenen Gruppen, nicht den in der
App gewählten: Es beantwortet „was läuft gerade", auch wenn jemand nebenbei einen
alten Einsatz nachbearbeitet. Dieselbe Abfrage wie `useLastFirecall`.

### Woher der Stand kommt

Gerendert wird immer aus den SharedPreferences (`EinsatzWidgetStore`). Ein
Widget-Update darf nicht auf das Netz warten, und ohne Netz bleibt der letzte
Stand sichtbar, mit „Stand hh:mm" darunter.

Frisch wird der Stand auf zwei Wegen:

1. **Die offene App** übergibt jeden Wechsel (`EinsatzWidgetSync` →
   `HomeScreen.updateEinsatz`). Die Zeiten rechnet die TS-Seite in Millisekunden
   um, damit die alten deutschen Schreibweisen (`DD.MM.YYYY HH:mm:ss`) nur an
   einer Stelle gelesen werden müssen.
2. **Das Widget selbst** liest bei geschlossener App aus Firestore
   (`EinsatzWidgetRefresher`): beim periodischen Update alle 30 Minuten (das
   Minimum von Android) und beim Tipp auf „Aktualisieren". Die Zeitangaben liest
   dann `FirecallTimeParser`, mit denselben Schreibweisen wie `parseTimestamp`.

Der zweite Weg braucht die **native** Firebase-Anmeldung. Die gibt es nach einer
Google-Anmeldung (`googleAuthAdapter` mit `skipNativeAuth: false`), nicht nach
einer Anmeldung mit Passkey oder E-Mail. Ohne sie bleibt das Widget beim Stand,
den die App zuletzt übergeben hat. Die Gruppen kommen aus dem Claim `groups` des
ID-Tokens, wie in den Firestore-Regeln; ein Einsatz-Gast (Claim `firecall`) liest
nur seinen Einsatz. Die Datenbank (dev `ffndev` oder prod) kennt der native Teil
erst, wenn die App sie einmal übergeben hat; bis dahin liest das Widget nicht.

Das Einsatz-Status-Widget bekommt keinen Push: Es ist an keinen Auslöser am
Server gebunden (siehe „Natives FCM und Registrierung“). Ein neuer Alarm
erscheint, sobald die App offen ist oder spätestens beim nächsten periodischen
Update.

### Laufend oder beendet

Ein Einsatz gilt als laufend, solange kein Abrücken eingetragen ist, aber höchstens
24 Stunden ab Alarm (`EinsatzWidgetModel.RUNNING_LIMIT_MS`). Viele Einsätze
bekommen nie ein Abrücken; ohne Grenze stünde der letzte davon wochenlang als
„laufend" am Startbildschirm. Die Dauer eines laufenden Einsatzes zählt ein
`Chronometer` selbst weiter. Dafür braucht es keine Aktualisierung, die Basis ist
die Alarmzeit umgerechnet auf `elapsedRealtime`.

## Natives FCM und Registrierung

Die Daten-Widgets (Atemschutz, Zusagen) bekommen ihren Stand als
**FCM-Datennachricht**. Web-Push gibt es im WebView der App nicht
(`messaging/unsupported-browser`), deshalb hat die App einen eigenen
`FirebaseMessagingService` (`WidgetFcmService.kt`). Er zeigt keine
Benachrichtigung, sondern legt den Stand in den Store des Widget-Typs und
zeichnet die Widgets neu.

- **Eine Registrierung je Installation**, nicht je Benutzer:
  `widgetDevice/{installationId}` mit `uid`, `token`, `firecallId` (der in der
  App gewählte Einsatz, für das Atemschutz-Widget), `groups` (die Gruppen des
  Benutzers, für das Zusagen-Widget; setzt der Server aus der Sitzung, nie vom
  Gerät, und frischt sie bei jeder Anmeldung, also jedem App-Start, auf) und
  `widgets` (welche Typen auf dem Gerät liegen). Am
  Sammelplatz teilen sich oft mehrere Tablets ein Konto. Die ID erzeugt die App
  einmal (`WidgetDevice.kt`).
- **Nur der Server liest und schreibt** die Sammlung (Firestore-Regel `if
  false`). Die Web-App meldet sich über die Server Action
  `registerWidgetDevice` an (`WidgetDeviceSync`): beim Start, beim
  Einsatzwechsel und wenn der native Teil `widgetRegistrationChanged` meldet
  (neuer Token, Widget abgelegt oder entfernt). Ohne Widgets löscht die Action
  die Registrierung, aber nur die eigene; dafür braucht es weder Einsatz noch
  Token, die Abmeldung geht also auch ohne gewählten Einsatz hinaus. Scheitert
  ein Aufruf (offline), versucht `WidgetDeviceSync` es beim nächsten Reconnect
  erneut (`onReconnect`, siehe docs/offline-modus.md).
- **Beim Logout** meldet `fbSignOut` das Gerät vorher ab
  (`unregisterWidgetDeviceBeforeSignOut`), solange die Sitzung noch gilt —
  sonst bekäme das Tablet weiter den Stand des abgemeldeten Kontos. Das ist
  nach Kräften: höchstens 2 Sekunden, Fehler werden geschluckt, der Logout
  wartet nicht länger.
- **Der Versand** (`src/server/widgets/sendWidgetUpdate.ts`) prüft je Gerät, ob
  der Benutzer den Einsatz noch sehen darf: Mitglied der Gruppe oder aktiver
  Gast, dieselben Regeln wie `userAuthorized`, aber ohne Sitzung. Der Stand wird
  höchstens zweimal gebaut, mit und ohne Schreibrecht (Knöpfe am Widget). Wer
  keinen Zugriff mehr hat, bekommt eine letzte Nachricht `revoked`; danach
  nimmt `revokeDeviceWidget` nur diesen Widget-Typ (bzw. beim Zusagen-Widget
  nur diese Gruppe) von der Registrierung, ein zweites Widget auf demselben
  Gerät bleibt angemeldet. Ungültige Token löscht der Versand ebenfalls. Er wirft
  nie: Eine Druckabfrage darf nicht am Widget scheitern.
- **Gelöscht wird nur bedingt**, in einer Transaktion: ein ungültiger Token
  nur, wenn noch genau dieser Token gespeichert ist (`deleteDeviceIf`), ein
  `revoked`-Widget nur, wenn noch derselbe Benutzer für denselben Einsatz bzw.
  dieselbe Gruppe eingetragen ist (`revokeDeviceWidget`). Zwischen Versand und Löschen kann sich das Gerät mit
  neuem Token oder einem anderen Konto neu angemeldet haben; diese Anmeldung
  bleibt stehen.
- Je Multicast gehen höchstens 500 Tokens hinaus (Grenze von
  `sendEachForMulticast`), mehr werden aufgeteilt. Andere Fehler als ungültige
  Token protokolliert der Versand als Warnung mit Anzahl und Fehlercodes.
- Gesendet wird mit hoher Priorität, damit die Nachricht auch bei beendeter App
  ankommt. FCM-Daten dürfen 4 KB nicht übersteigen, deshalb begrenzt jeder
  Widget-Typ seinen Stand selbst. Liegt die Nachricht über 3800 Bytes, warnt
  der Versand im Log, bevor FCM sie ablehnt.

## Aufträge vom Widget

Knöpfe an einem Widget öffnen ein natives Popup. Das Popup erfasst nur die
Eingabe; **gespeichert wird über die Web-App**, mit denselben Funktionen wie
in ihren Dialogen. Tagebuch, Termine, Audit-Log und die Offline-Warteschlange
gibt es so nur einmal.

1. Das Popup baut einen Auftrag `{ id, type, firecallId, action, targetId,
   values }` und gibt ihn an `WidgetActionBus`.
2. Läuft der WebView, bekommt er das Ereignis `widgetAction`.
   `WidgetActionRunner` prüft den Auftrag (`parseWidgetActionRequest`), gibt ihn
   an den Handler des Widget-Typs und antwortet mit `completeWidgetAction`.
3. Kommt binnen 4 Sekunden keine Antwort oder hört niemand zu, öffnet das
   Popup die App mit dem Auftrag als Extra `WIDGET_ACTION`. `MainActivity`
   reicht ihn an das Plugin; die Web-App holt ihn mit
   `takePendingWidgetAction` ab und zeigt das Ergebnis als Snackbar. Dazu
   kommt die Seite des Widgets als Startpfad (`WidgetActionIntents.pathFor`:
   Zusagen `/einteilung`, Atemschutz `/atemschutzueberwachung`); ohne ihn
   zeigte die WebView die zuletzt offene Seite, und wer aus dem Zusagen-Widget
   kam, landete etwa in der Atemschutzüberwachung. Weil die App dann eine Seite
   lädt, bekommt die alte Seite den Auftrag nicht mehr als Ereignis: Sie könnte
   ihn annehmen und beim Neuladen mitten im Speichern verlieren. Die neue Seite
   holt ihn beim Mount ab (`fromStart`, Snackbar). Normale Zustellungen aus
   dem Popup tragen das Feld nicht.

Ein Auftrag kann so zweimal ankommen (Antwort nach dem Zeitlimit, dann der
Start). Der Runner merkt sich erledigte IDs in `sessionStorage` und führt
keinen zweimal aus. Braucht der Handler länger als die 4 Sekunden, ist der
Auftrag beim zweiten Eintreffen noch nicht erledigt: Dafür hält der Runner
laufende Aufträge modulweit fest, die zweite Zustellung wartet auf die erste
und meldet dasselbe Ergebnis, statt den Handler erneut zu rufen.
`notifyListeners` von Capacitor ist nicht threadsicher; Ereignisse aus dem
FCM-Dienst und Aufträge an die Web-App gehen deshalb über den Main-Thread.

## Atemschutz-Widget

Denselben Stand zeigt die Uhr-App; eine Uhr zählt bei der Registrierung wie ein
abgelegtes Widget ([wear-os.md](wear-os.md)).

Für das Tablet am Sammelplatz: die Trupps des **in der App gewählten**
Einsatzes mit Restzeit, vermutetem Druck und Ziel, wahlweise mit Fortschrittsbalken
(Einstellung je Widget). Ein Tausch-Symbol im Kopf öffnet `/einsaetze` zum
Wechseln, Titel und leerer Zustand öffnen `/atemschutzueberwachung`.

- **Stand:** `buildAtemschutzWidgetState` (`src/common/atemschutzWidget.ts`)
  baut ihn für Server und App gleich: nur die jüngste Bereitstellung je Trupp,
  ohne abgemeldete und ohne schon an den Sammelplatz übergebene Trupps
  (`ueberwachungBis`), im Einsatz nach Dringlichkeit, Wartende nach
  `bereitSeit`. Höchstens 8 Trupps (`more`), Ziel auf 40 Zeichen gekürzt, und
  notfalls werden die am wenigsten dringenden weggelassen, bis das ganze
  Datenobjekt unter 3800 Bytes bleibt.
- **Woher:** Der Server sendet aus `planeUeberwachungWarnung` (nach jeder
  Änderung eines Trupps, die eine Warnung plant) und aus dem Cron
  `/api/atemschutz/ueberwachung-check`; ohne angemeldetes Gerät liest er
  nichts. Die offene App schreibt ihr eigenes Widget direkt
  (`AtemschutzWidgetSync`). Ein im Widget angelegter Trupp plant über
  `planeWarnung` und schickt damit den neuen Stand, ebenso die Übergabe an den
  Sammelplatz. Ein auf der Seite angelegter Trupp löst keinen Push aus; andere Geräte
  sehen ihn erst mit dem nächsten Cron bzw. der nächsten Änderung.
- **Ohne Netz weiterzählen:** Die Restzeit läuft als `Chronometer`, die
  Farbwechsel (gelb bei einem Drittel der erwarteten Dauer vor dem Rückzug, rot
  ab `kritischAt`) plant ein `AlarmManager.setAndAllowWhileIdle`. Ein Stand
  älter als 15 Minuten wird orange markiert.
- **Vermuteter Druck:** Im Einsatz zeigt die Zeile „≈ 182 bar (210 bar um
  10:38)“: vorne der fortgeschriebene Druck, dahinter die Messung, auf der er
  beruht (`druck`/`druckAt`, der letzte Messpunkt aus `berechneStand`, ohne
  Abmarschdruck der angenommene Fülldruck). Nur der letzte gemessene Druck half
  wenig: Er ist nach zehn Minuten Atemschutz bei üblichem Verbrauch schon um
  rund 50 bar überholt. Ausgangswert ist `vermutet`, der vermutete Druck der
  Karte zu `generatedAt`, nicht die Messung: Die Karte zählt Pausen
  (abgeschlossener Lungenautomat) nicht als Atemzeit, und das Widget kennt die
  Pausen nicht. Ab `generatedAt` schreibt `AtemschutzWidgetModel.estimatedDruck`
  mit dem maßgeblichen Verbrauch `barProMin` fort, also auch ohne Netz. In
  einer laufenden Pause fehlt `barProMin` und der Wert bleibt stehen; ihr Ende
  ist eine Meldung und schickt einen neuen Stand. Solange ein Druck über 0
  fortgeschrieben wird, zeichnet das Widget jede Minute neu
  (`ESTIMATE_REFRESH_MS`, im Doze seltener, das genügt). Außerhalb des
  Einsatzes bleibt es beim gemessenen Druck.
- **Reihenfolge der Pushes:** FCM garantiert keine Reihenfolge; ein Push mit
  älterem `generatedAt` als der gespeicherte Stand desselben Einsatzes wird
  verworfen, und die `firecallId` der Nachricht muss zur Nutzlast passen.
- **Knöpfe** (nur mit `canWrite`): ▶ Abmarsch mit Einsatzauftrag (bereit,
  zugeteilt), Druckabfrage und „Einsatz beenden" (im Einsatz), ↻ wieder einsatzbereit
  (zurück, = `bereitZumAbmarsch`). Die Druckabfrage ist mit dem vermuteten Druck
  vorbelegt (`suggestedDruck`). Die Popups schicken die Aufträge über die
  Auftragsbrücke; ausgeführt werden sie von `useAtemschutzWidgetAction` mit den
  Funktionen aus `useTruppActions`, die auch die Überwachungsseite nutzt. Der
  Handler lehnt einen Auftrag für einen anderen als den gewählten Einsatz ab und
  wartet beim Kaltstart bis zu 10 Sekunden, bis der Einsatz bekannt ist.
- **Neuer Trupp („+" im Kopf, nur mit `canWrite`):** `AtemschutzCreateActivity`
  mit Truppname, Feuerwehr, drei Namen und Einheit, Auftrag `anlegen` ohne Ziel.
  Nichts davon ist Pflicht: Leere Felder fehlen im Auftrag, und einen Trupp ohne
  Namen nummeriert der Handler (`withTruppName`). Ältere Apps verlangen Feuerwehr
  und einen Namen noch selbst. Angelegt wird über `useTruppActions().anlegen`, mit demselben
  `neuerUeberwachungsTrupp` wie die Seite: bereit, überwacht vom Anlegenden.
  Die Vorschläge (`AtemschutzHints`: Namen wie im Dialog, Feuerwehr des
  Einsatzes zuerst, Fahrzeuge und Einheiten, die eigene Einheit des Geräts aus
  `asue-einheit`) legt nur die offene App ab (`updateAtemschutzHints`), nicht
  FCM: Mit bis zu 300 Namen sprengten sie die 4 KB, und sie ändern sich kaum.
  Sie bleiben wie der Stand bis zum Entfernen des letzten Widgets am Gerät.

## Zusagen-Widget

Für den laufenden Alarm: wer zugesagt hat und wer auf welchem Fahrzeug sitzt,
mit Einteilen direkt aus dem Widget. Es zeigt den **jüngsten Einsatz der
eigenen Gruppen** (wie das Einsatz-Status-Widget), nicht den in der App
gewählten. Anders als das Einsatz-Status-Widget gibt es **keine
24-Stunden-Grenze**: Der jüngste Einsatz bleibt stehen, bis ein neuer kommt,
damit sich die Einteilung auch nach einem Tag noch nachtragen und prüfen lässt.
„Kein laufender Alarm“ heißt nur noch: kein Einsatz der eigenen Gruppen
(etwa als Gast). Die Uhr seit dem Alarm zählt bis 24 Stunden
(`ZusagenWidgetModel.ELAPSED_MAX_MS`); danach stehen dort Datum und Uhrzeit des
Alarms, weil „77:05:12“ niemandem hilft. Gäste sehen es nicht.

- **Stand:** `buildZusagenWidgetState` (`src/common/zusagenWidget.ts`):
  Fahrzeuge mit Zusammenfassung `"<Anzahl>[/<Sitze>] GK MA ATS×2"` (die
  Schreibweise „1:6“ geht nicht, die Trennung Führung/Mannschaft ist nicht
  verlässlich gespeichert) und fehlenden Positionen als Kürzel, bei mehr als
  einer mit Fehlmenge (`ATS×2`; `missing`, der native Teil hängt „fehlt“ an),
  dann die Personen mit Index
  des Fahrzeugs, Kürzel der Funktion und Qualifikationen. Ausgeblendete
  Empfänger (Tablets) fehlen. Höchstens 60 Personen, Namen auf 30 Zeichen, und
  notfalls fallen Personen ohne Fahrzeug weg, bis 3800 Bytes eingehalten sind.
  Reicht das ohne eine einzige Person noch nicht (sehr viele Fahrzeuge oder
  Funktionen), verlieren die Fahrzeuge ihre Details — `missing` und die
  Kürzel in `summary`, die Anzahl bleibt —, dann fallen Fahrzeuge von hinten
  weg (Reihenfolge der Ausrückeordnung), zuletzt Funktionen der Auswahl
  (`shrinkZusagenWidgetState`). Der Vertrag bleibt derselbe.
  `sendWidgetUpdate` verschickt eine Nutzlast über 4096 Bytes (Grenze von FCM)
  gar nicht, sondern warnt nur: Sie käme ohnehin nicht an, die Geräte behalten
  ihren letzten Stand.
  `proposeLabel` sagt, ob der Knopf „Vorschlag“ oder „Fahrzeuge auffüllen“
  heißt; fehlt es, gibt es keine Regeln und der Knopf ist ausgegraut. Am Server
  wird es ohne Personalstand gerechnet (jeder Tick wäre sonst teuer), es kann
  also bei Reservisten ohne Fahrzeug von der App abweichen.
- **Was fehlt:** `missingPositions` (`src/common/crew/vehicleSummary.ts`) nimmt
  die Positionen des Fahrzeugs aus den Einteilungsregeln
  (`groupConfig/einteilung`, `positions` je Fahrzeug, Anzahl fehlt → 1) und
  zieht die Besatzung mit dieser Funktion ab, danach die mit einer ersetzenden
  Funktion (`replacedBy`, etwa EL statt ZK). Nicht die Zählfunktionen der
  Zusammenfassung: Die gelten für jedes Fahrzeug gleich und meldeten auf einem
  Kommando- oder Tankfahrzeug ATS als fehlend, das dort gar nicht vorgesehen
  ist. Ein Fahrzeug ohne Regel meldet nichts.
- **Erst senden, wenn alles geladen ist:** `ZusagenWidgetSync` schweigt,
  solange der jüngste Einsatz, die Besatzung, die Fahrzeuge oder die Regeln
  noch laden. Sonst ginge beim Start der App erst ein leerer oder halber Stand
  hinaus und überschriebe den guten Stand im Widget, bis die Daten da sind.
- **Kette am Server:** `POST /api/einsatz` ruft `startZusagenChain` und wartet
  darauf; die Funktion ist bewusst schlank (eine Abfrage, ein Cloud Task) und
  wirft nie. Abgleich und erster Versand laufen erst im ersten Tick,
  spätestens 10 Sekunden später, in einer eigenen Anfrage. Nicht mit `after()`
  nach der Antwort: Cloud Run läuft mit `cpu_idle`, Arbeit nach der Antwort
  bekäme womöglich keine CPU mehr, und gerade der erste Stand eines Alarms soll
  ankommen. Nur wenn ein Zusagen-Gerät der Gruppe angemeldet ist (`devicesForGroup`: Abfrage
  `groups array-contains`, Filter auf `widgets` im Code, weil Firestore nur ein
  `array-contains` je Abfrage kennt), plant sie einen Cloud Task auf der Queue
  der Atemschutzwarnungen (gemeinsame Hilfe `src/server/cloudTasks.ts`). Der
  Tick `POST /api/widgets/zusagen-tick` (`cronRequired`, Aufrufer
  `ATEMSCHUTZ_TASKS_INVOKER`, der in `CRON_INVOKER_EMAILS` stehen muss) gleicht
  die Zusagen ab (`syncFirecallCrewFromBlaulichtSms`, derselbe Weg wie der
  Monitor, mit dessen Zwischenspeicher), sendet und plant den nächsten Tick:
  alle 10 Sekunden in den ersten 10 Minuten nach dem Alarm, dann alle 30, Ende
  nach 20 Minuten, wenn der Einsatz fehlt oder gelöscht ist oder sobald kein
  Gerät mehr angemeldet ist. Scheitert schon das Lesen von Einsatz oder
  Geräten (Firestore kurz nicht erreichbar), endet die Kette nicht: Der Tick
  plant trotzdem den nächsten (`failed: true` im Ergebnis), bis die 20 Minuten
  um sind. Der Zeitpunkt ist der nächste Rasterpunkt des Takts **nach** dem
  Lauf (aufgerundet, nicht gerundet: ein verspäteter Tick übersprünge sonst
  einen Schlitz), der Task heißt
  `zusagen-<firecallId>-<Zeitschlitz>`; so landen zwei Ketten aus zwei Alarmen
  auf demselben Namen, Cloud Tasks lehnt den zweiten ab (`ALREADY_EXISTS` gilt
  nicht als Fehler). Der Tick antwortet auch bei Fehlern mit 200, damit Cloud
  Tasks nicht wiederholt. Lokal ohne Queue gibt es keine Kette.
- **Außerhalb der Kette:** Nach jeder Änderung aus dem Widget und beim
  Aktualisieren-Knopf sendet `pushZusagenWidget` an alle Geräte der Gruppe.
  Auslösen darf das nur ein Mitglied der Gruppe des Einsatzes
  (`actionUserAuthorizedForFirecall` mit `requireGroupMember`), kein
  Einsatz-Gast, denn der Versand geht an die ganze Gruppe. Nach einer Änderung
  wartet der Handler zuerst auf die Bestätigung des Servers für seinen
  Schreibvorgang (`commitBatchLocal` gibt sie als Promise zurück, höchstens
  10 Sekunden, `SERVER_ACK_WAIT_MS`): Der Versand liest die Besatzung am
  Server, und ginge er früher hinaus, bekämen die Widgets den alten Stand mit
  einem jüngeren `generatedAt` — der gewinnt am Gerät. Ohne Bestätigung in der
  Zeit entfällt der Versand, der nächste Tick oder die offene App holt ihn
  nach; lehnt der Server ab, meldet der Auftrag einen Fehler. Die offene App
  schreibt ihr eigenes Widget (`ZusagenWidgetSync`).
- **Mehrere Pushes:** Ein Benutzer in mehreren Gruppen bekommt die Stände aller
  Gruppen. Das Widget behält bei verschiedenen Einsätzen den mit dem jüngeren
  `alarmAt`, damit eine noch laufende Kette eines älteren Alarms den neuen nicht
  verdrängt; beim selben Einsatz gewinnt das jüngere `generatedAt`.
- **Veraltet:** Während der 20 Minuten der Kette wird der Stand nach 2 Minuten
  ohne Push orange, danach nach 15 Minuten; ein Wecker zeichnet an der Grenze
  neu.
- **Aufbau:** Jedes Fahrzeug ist eine Karte mit Farbbalken (grün vollständig,
  rot mit fehlenden Positionen laut Regel), Stärke und Positionen, darunter die
  Besatzung mit fettem Kürzel der Funktion. Darunter jede noch nicht
  eingeteilte Zusage als Karte mit je einem Chip für die ersten vier Fahrzeuge
  der Ausrückeordnung (`ZusagenActionInput.QUICK_VEHICLES`; vier, weil mehr in
  einer Zeile nicht mehr lesbar ist, für die übrigen bleibt das Popup). Ein
  RemoteViews-Listeneintrag kann keine beliebig vielen Knöpfe tragen, deshalb
  feste Plätze, leere unsichtbar statt weg, damit alle gleich breit bleiben.
- **Einteilen** (nur mit `canWrite`): Chip antippen teilt sofort als FM ein
  (`quickAssignValues`; fehlt FM in der Auswahl, ohne Funktion), das Popup zeigt
  nur den Fortschritt. Alle Listeneinträge teilen sich eine
  PendingIntent-Vorlage, darum läuft auch der Chip über `ZusagenActionActivity`
  (`KIND_QUICK_ASSIGN`) und nicht über die unsichtbare Activity.
  Karte antippen → Fahrzeug (oder „nicht eingeteilt“) → Funktion, Auftrag
  `assign` mit der **ID** der Funktion. „Ohne Funktion“ gibt es dort nicht: FM
  ist die Vorgabe der Fahrzeugeinteilung, vorgewählt ist die bisherige Funktion,
  sonst FM; Antippen teilt ein, „Einteilen“ übernimmt die Vorwahl.
  Fahrzeug antippen → Liste zum Abhaken, Auftrag `setVehicle`
  mit allen Abgehakten (`personIds`) und allen, die in der Liste standen
  (`shownIds`, je höchstens 100). Wer von einem anderen Fahrzeug kommt, behält
  seine Funktion (wie beim Ziehen in der App), Abgehakte verlieren sie.
  Abgenommen wird nur, wer in `shownIds` steht und in `personIds` fehlt: Die
  Liste zeigt nur den Stand des Widgets (höchstens 60, womöglich veraltet),
  und wer dort fehlte, konnte gar nicht abgehakt bleiben. Fehlt `shownIds`
  (ältere App), nimmt der Auftrag niemanden ab. Eine Auswahl ohne Änderung
  schickt nichts.
- **Vorschlag** führt `proposeCrew` sofort aus und meldet das Ergebnis als Toast
  („2 eingeteilt, offen: GK am TLF“). Rückgängig gibt es nicht; korrigiert wird
  im Widget oder in der App. Anders als in der App schaltet der Handler keine
  Fahrzeuge laut Ausrückeordnung zu: Ohne aktives Fahrzeug scheitert er mit
  einer Meldung.
- **Unsichtbare Activity:** Vorschlag und Aktualisieren haben kein Popup,
  laufen aber über eine durchsichtige Activity statt einen Broadcast. Der
  Rückfall nach 4 Sekunden muss die App öffnen können, und das darf ein
  Broadcast-Empfänger im Hintergrund nicht. Aktualisieren ohne laufenden Alarm
  öffnet gleich die Fahrzeugeinteilung, weil ein Auftrag ohne Einsatz
  abgelehnt würde.
- **Handler:** `useZusagenWidgetAction` arbeitet mit dem Einsatz des Auftrags,
  nicht dem gewählten. Deshalb liegt die Schreiblogik der Einteilung als reine
  Funktionen mit `firecallId` in `src/common/crew/crewWrites.ts`;
  `useCrewAssignments` nutzt sie ebenfalls. Offline wird lokal geschrieben und
  der Push übersprungen; online wartet der Push auf die Bestätigung des
  Servers (siehe „Außerhalb der Kette“).

## Fahrzeug anheften

Auf der Fahrzeugseite im Fahrtenbuch heftet `PinToHomeScreenButton` die Seite
über `ShortcutManagerCompat.requestPinShortcut` an. Der Knopf erscheint nur in
der Android-App und nur, wenn der Launcher angeheftete Shortcuts annimmt. Ob der
Shortcut wirklich entsteht, entscheidet der Launcher mit seiner eigenen Rückfrage.
In der iOS-App kommt die Seite stattdessen in die Auswahl des Schnellstart-Widgets,
siehe [iOS-App](#ios-app).

## Ältere App, neuer Server

Die App lädt ihre Seiten vom Server. Eine installierte App ohne das Plugin
`HomeScreen` bekommt denselben Web-Code. `src/lib/nativeHomeScreen.ts` prüft
deshalb `Capacitor.isPluginAvailable`; ohne Plugin ist jeder Aufruf ein No-op.

## iOS-App

Alles oben gilt auch für iOS, soweit hier nichts anderes steht. Dieselben Plugin-
Methoden, dieselben Zustände vom Server, dieselbe Registrierung (`platform: 'ios'`).
Die Logik liegt in `capacitor/ios/EinsatzkarteKit/Sources/HomeScreenKit`, die Tests
entsprechen denen in Kotlin. Der Katalog der Ziele hat damit eine vierte Kopie
(`LaunchCatalog.swift`), `launchTargets.test.ts` prüft sie mit.

- **App und Widgets sind zwei Prozesse.** Sie teilen den Stand über die App Group
  `group.at.ffnd.einsatzkarte`. Die Widgets selbst kennen weder Firebase noch das Netz.
- **Knöpfe ohne Eingabe öffnen die App** (Zusage einteilen, Vorschlag, Zusagen
  aktualisieren, „Wieder bereit"). iOS hält die Web-Oberfläche im Hintergrund an, die
  Frist von 4 s würde fast immer ablaufen. Nur „Aktualisieren" beim Einsatz-Status
  läuft im Hintergrund, es liest Firestore nativ.
- **Knöpfe mit Eingabe** sind Links (`at.ffnd.einsatzkarte://…`) und öffnen ein Blatt
  über der App. Links kann jede andere App aufrufen, darum speichert ein Link nie
  etwas; erst der Knopf im Blatt tut das.
- **Stille Pushes statt laufender Zustellung.** Das Widget rechnet Zeiten,
  Farbwechsel und geschätzten Druck für 2 h voraus. Kommt länger nichts, wird „Stand
  hh:mm" orange.
- **Kleinste Widget-Größe ohne Knöpfe:** Bei Atemschutz und Zusagen öffnet ein Tippen
  die Seite. iOS-Widgets lassen sich nicht scrollen, daher kommen Trupps nach
  Dringlichkeit und unvollständige Fahrzeuge zuerst, der Rest steht als Anzahl da.
- **Hinzugefügte und entfernte Widgets** meldet iOS nicht. Die App vergleicht beim
  Öffnen und registriert sich dann neu.
- **App-Shortcuts:** iOS zeigt höchstens vier. Die Einstellungen fehlen dort, sie
  liegen in den iOS-Einstellungen.
