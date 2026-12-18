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

Natives FCM gibt es in der App nicht, deshalb kein Push an das Widget. Ein
neuer Alarm erscheint, sobald die App offen ist oder spätestens beim nächsten
periodischen Update.

### Laufend oder beendet

Ein Einsatz gilt als laufend, solange kein Abrücken eingetragen ist, aber höchstens
24 Stunden ab Alarm (`EinsatzWidgetModel.RUNNING_LIMIT_MS`). Viele Einsätze
bekommen nie ein Abrücken; ohne Grenze stünde der letzte davon wochenlang als
„laufend" am Startbildschirm. Die Dauer eines laufenden Einsatzes zählt ein
`Chronometer` selbst weiter. Dafür braucht es keine Aktualisierung, die Basis ist
die Alarmzeit umgerechnet auf `elapsedRealtime`.

## Fahrzeug anheften

Auf der Fahrzeugseite im Fahrtenbuch heftet `PinToHomeScreenButton` die Seite
über `ShortcutManagerCompat.requestPinShortcut` an. Der Knopf erscheint nur in
der Android-App und nur, wenn der Launcher angeheftete Shortcuts annimmt. Ob der
Shortcut wirklich entsteht, entscheidet der Launcher mit seiner eigenen Rückfrage.

## Ältere App, neuer Server

Die App lädt ihre Seiten vom Server. Eine installierte App ohne das Plugin
`HomeScreen` bekommt denselben Web-Code. `src/lib/nativeHomeScreen.ts` prüft
deshalb `Capacitor.isPluginAvailable`; ohne Plugin ist jeder Aufruf ein No-op.
