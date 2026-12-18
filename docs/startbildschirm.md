# Startbildschirm: Shortcuts und Widgets der Android-App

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

Die Daten-Widgets (Atemschutz, später Zusagen) bekommen ihren Stand als
**FCM-Datennachricht**. Web-Push gibt es im WebView der App nicht
(`messaging/unsupported-browser`), deshalb hat die App einen eigenen
`FirebaseMessagingService` (`WidgetFcmService.kt`). Er zeigt keine
Benachrichtigung, sondern legt den Stand in den Store des Widget-Typs und
zeichnet die Widgets neu.

- **Eine Registrierung je Installation**, nicht je Benutzer:
  `widgetDevice/{installationId}` mit `uid`, `token`, `firecallId` (der in der
  App gewählte Einsatz) und `widgets` (welche Typen auf dem Gerät liegen). Am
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
  keinen Zugriff mehr hat, bekommt eine letzte Nachricht `revoked`, danach ist
  die Registrierung weg. Ungültige Token löscht der Versand ebenfalls. Er wirft
  nie: Eine Druckabfrage darf nicht am Widget scheitern.
- **Gelöscht wird nur bedingt** (`deleteDeviceIf`, in einer Transaktion):
  ein ungültiger Token nur, wenn noch genau dieser Token gespeichert ist, eine
  `revoked`-Registrierung nur, wenn noch derselbe Benutzer für denselben
  Einsatz eingetragen ist. Zwischen Versand und Löschen kann sich das Gerät mit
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
   `takePendingWidgetAction` ab und zeigt das Ergebnis als Snackbar. Läuft
   die App schon, kommt der Auftrag über `onNewIntent` sofort als Ereignis
   `widgetAction`, dann mit `fromStart: true` — das Popup ist zu, also zeigt
   der Runner auch hier die Snackbar. Normale Zustellungen aus dem Popup
   tragen das Feld nicht.

Ein Auftrag kann so zweimal ankommen (Antwort nach dem Zeitlimit, dann der
Start). Der Runner merkt sich erledigte IDs in `sessionStorage` und führt
keinen zweimal aus. Braucht der Handler länger als die 4 Sekunden, ist der
Auftrag beim zweiten Eintreffen noch nicht erledigt: Dafür hält der Runner
laufende Aufträge modulweit fest, die zweite Zustellung wartet auf die erste
und meldet dasselbe Ergebnis, statt den Handler erneut zu rufen.
`notifyListeners` von Capacitor ist nicht threadsicher; Ereignisse aus dem
FCM-Dienst und Aufträge an die Web-App gehen deshalb über den Main-Thread.

## Atemschutz-Widget

Für das Tablet am Sammelplatz: die Trupps des **in der App gewählten**
Einsatzes mit Restzeit, letztem Druck und Ziel, wahlweise mit Fortschrittsbalken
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
  (`AtemschutzWidgetSync`). Ein neu angelegter oder an den Sammelplatz
  übergebener Trupp löst keinen Push aus; andere Geräte sehen ihn erst mit dem
  nächsten Cron bzw. der nächsten Änderung.
- **Ohne Netz weiterzählen:** Die Restzeit läuft als `Chronometer`, die
  Farbwechsel (gelb bei einem Drittel der erwarteten Dauer vor dem Rückzug, rot
  ab `kritischAt`) plant ein `AlarmManager.setAndAllowWhileIdle`. Ein Stand
  älter als 15 Minuten wird orange markiert.
- **Reihenfolge der Pushes:** FCM garantiert keine Reihenfolge; ein Push mit
  älterem `generatedAt` als der gespeicherte Stand desselben Einsatzes wird
  verworfen, und die `firecallId` der Nachricht muss zur Nutzlast passen.
- **Knöpfe** (nur mit `canWrite`): ▶ Abmarsch mit Einsatzauftrag (bereit,
  zugeteilt), Druckabfrage und Rückkehr (im Einsatz), ↻ wieder bereit
  (zurück, = `bereitZumAbmarsch`). Die Popups schicken die Aufträge über die
  Auftragsbrücke; ausgeführt werden sie von `useAtemschutzWidgetAction` mit den
  Funktionen aus `useTruppActions`, die auch die Überwachungsseite nutzt. Der
  Handler lehnt einen Auftrag für einen anderen als den gewählten Einsatz ab und
  wartet beim Kaltstart bis zu 10 Sekunden, bis der Einsatz bekannt ist.

## Fahrzeug anheften

Auf der Fahrzeugseite im Fahrtenbuch heftet `PinToHomeScreenButton` die Seite
über `ShortcutManagerCompat.requestPinShortcut` an. Der Knopf erscheint nur in
der Android-App und nur, wenn der Launcher angeheftete Shortcuts annimmt. Ob der
Shortcut wirklich entsteht, entscheidet der Launcher mit seiner eigenen Rückfrage.

## Ältere App, neuer Server

Die App lädt ihre Seiten vom Server. Eine installierte App ohne das Plugin
`HomeScreen` bekommt denselben Web-Code. `src/lib/nativeHomeScreen.ts` prüft
deshalb `Capacitor.isPluginAvailable`; ohne Plugin ist jeder Aufruf ein No-op.
