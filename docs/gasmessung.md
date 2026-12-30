# Gasmessung (Dräger X-am über Bluetooth)

Die Einsatzkarte liest die Messwerte eines Dräger X-am über Bluetooth LE, zeigt
sie live an und schreibt sie auf Wunsch als Messpunkte in eine Ebene auf der
Karte. Bedienung und Aufbau folgen dem Radiacode.

**Stand:** Gebaut nach der Schnittstellenbeschreibung des Herstellers und mit
nachgebildeten Daten getestet. **Mit einem echten Gerät ist noch nichts
geprüft**, siehe [Offen](#offen).

## Die Anzeige ist kein Alarm

Funk kann ausfallen oder verzögert sein. Maßgeblich bleibt der Alarm am Gerät;
der Hinweis dazu steht auf der Seite. Daraus folgen drei Regeln:

- **Kein Messwert ist nie 0.** Ein ungültiger Wert bleibt leer, in der Anzeige,
  über die Capacitor-Brücke (Feld fehlt) und am Messpunkt.
- **Alte Werte verfallen.** Nach 15 s ohne Bestätigung gilt ein Kanal als ohne
  Messwert. Schweigt ein Kanal 5 s, liest die App ihn aktiv nach, denn das Gerät
  meldet nur Änderungen: Stille heißt „unverändert" oder „abgerissen".
- **Alarme warten nicht auf den Takt.** Ändert sich der Status, entsteht sofort
  ein Messpunkt (frühestens nach 1 s), auch zwischen zwei regulären Punkten.

## Alarm in der App und im Tagebuch

Meldet das Gerät eine Alarmschwelle (A1, A2, A3, STEL, TWA), zeigt
`GasAlarmWatcher` das auf jeder Seite an und schreibt einen Eintrag ins
Einsatztagebuch, auch ohne laufende Aufzeichnung. Die Schwellen kommen immer vom
Gerät, die App rechnet keine eigenen. Regeln in `gasAlarms.ts`:

- **Jede Stufe nur einmal** bis zur Entwarnung, auch wenn der Wert pendelt.
- **Entwarnung erst nach 10 s ohne Alarm.** Der Eintrag trägt die Zeit, zu der
  der Alarm endete, nicht die nach der Wartezeit.
- **Kein Messwert ist keine Entwarnung.** Bei abgerissener Verbindung bleibt der
  Alarm mit einem Hinweis stehen. Wer bewusst trennt, beendet die Überwachung;
  dann gibt es keinen Eintrag zur Entwarnung.
- **Eine Lücke in der Beobachtung zählt nicht mit.** Nach einem Abriss oder wenn
  die Seite geschlafen hat, beginnen die 10 s neu.
- **Neu laden meldet nichts doppelt.** In der Android-App überlebt die Verbindung
  das Neuladen; die gemeldeten Alarme liegen dafür in `localStorage`. Nach einer
  neuen Verbindung beginnt die Überwachung von vorn.
- Sensorfehler lösen keinen Alarm aus, sie stehen nur auf der Seite.

Das läuft in der Web-Oberfläche. Ist die Android-App im Hintergrund oder der
Bildschirm gesperrt, kann die Meldung erst beim Öffnen kommen; der native
Service schreibt nur Messpunkte und keine Tagebucheinträge.

## Messwerte von Hand ins Tagebuch

„Ins Einsatztagebuch" auf den Seiten Gasmessung und Strahlenmessung öffnet den
üblichen Dialog für einen neuen Eintrag, ausgefüllt mit den aktuellen Werten
und dem Standort des Geräts (`MeasurementDiaryButton`, Texte in
`measurementDiaryEntry.ts`). Alles lässt sich dort noch ändern.

- **Werte, Uhrzeit, Standort und Einsatz gelten vom Tippen an.** Der offene Dialog ändert
  sich nicht mehr, auch wenn inzwischen ein anderer Einsatz der aktuelle wird.
- **Ohne aktuellen Wert ist der Knopf gesperrt.** Die 15 s gelten hier auch für
  den Radiacode. Hat nur ein Teil der Gaskanäle einen Wert, steht bei den anderen
  „kein Messwert", nie 0; Alarm und Kanalfehler stehen in Klammern dahinter.
- **Der Standort darf höchstens 15 s alt sein**, wie die Messwerte und wie bei der
  Aufzeichnung auf iOS und der Uhr: Zu Fuß sind das 20 m, und in einem Gebäude
  stünde sonst der letzte Punkt vor der Tür da. Ohne aktuellen Standort fehlt die
  Zeile und man trägt den Messort selbst ein; gewartet wird nicht.
- **Die Ortung startet erst mit einem verbundenen Gerät.** Das bloße Öffnen der
  Seite fragt nicht nach der Berechtigung.
- **`lat`/`lng` am Eintrag** stehen nur, solange der Text sie nennt. Der
  Elementdialog gibt sonst jedem Tagebucheintrag unsichtbar die Koordinaten des
  Feuerwehrhauses mit (`keepMeasuredPosition`).
- **Keine Adresse:** Die App kann Adressen nur suchen, nicht zu einer Position
  finden.
- **Außerhalb von `/einsatz/…`** geht der Eintrag in den Einsatz aus der Kopfzeile:
  den zuletzt gewählten, sonst den neuesten.

## Ein Feld je Gas und Einheit

Datenfelder heißen `co_ppm`, `ch4_ueg`, `ch4_vol`. Dasselbe Gas kann im Betrieb
von %UEG auf Vol% wechseln; ein gemeinsames Feld würde Zahlen mischen, die um
Größenordnungen auseinanderliegen. Welche Gase es gibt, weiß erst das Gerät.
Darum ergänzt `RecordingLayerSchemaSync` die Felder der Ebene während der Aufzeichnung.
Es geht dabei vom aktuellen Dokument aus und ruht im Historien-Modus, sonst
überschriebe ein alter Stand die Ebene.

Meldet das Gerät einen Wechsel der Einheit, gelten Werte erst wieder, wenn die
neue Einheit gelesen ist. Sonst stünden 5 Vol% kurz als 5 %UEG da.

Die Punkte gehen immer in den Einsatz, in dem die Aufzeichnung begonnen hat, auch
wenn inzwischen ein anderer der aktuelle ist.

Neue Gas-Ebenen haben „Labels anzeigen" aus: Mit mehreren Gasen sind die
Beschriftungen so breit, dass sie die Spur verdecken. „Im Karten-Label
anzeigen" am Datenfeld (`labelFields`) beschränkt sie auf einzelne Gase.

Neue Gas-Ebenen zeigen die Werte als IDW-Interpolation. Sie bleibt im
gemessenen Wertebereich und braucht weder Wind noch Quelle. Eine Heatmap würde
die Punktdichte mitzeichnen: Wer länger stehen bleibt, sähe mehr Gas. Für die
Suche nach der Quelle oder eine Prognose stellt man auf die Ausbreitungsmodelle
um. Radiacode-Ebenen beginnen mit Inverse-Square, das gilt nur für Strahlung.

Feldnamen, Status- und Punkttexte entstehen in TypeScript (`reading.ts`), Kotlin
(`GasReading.kt`) **und** Swift (`GasReading.swift`) und müssen gleich sein, weil
alle in dieselben Ebenen schreiben. Wer eine Seite ändert, ändert die anderen samt
Test mit. Dasselbe gilt für die Regeln beim Verbinden und beim Wechsel der Einheit
(`GasConnectionPolicy`, `GasChannelState`).

## Wetter am Messpunkt

Jeder Punkt einer Gas- oder Radiacode-Aufzeichnung bekommt Lufttemperatur,
Luftfeuchte, Wind, Windspitze und Windrichtung (Felder `wetter_*`,
`stationWeather.ts`). Quelle sind die TAWES-Stationen der GeoSphere Austria, alle
10 Minuten neu.

- **Es sind Stationswerte, keine Messung vor Ort.** Darum stehen Station,
  Entfernung und Uhrzeit in `wetter_station`. Weiter als 40 km oder älter als
  60 Minuten wird nichts eingetragen.
- **Luft und Wind können von verschiedenen Stationen kommen.** Manche messen nur
  Wind, etwa eine der beiden in Neusiedl.
- **Der Standort verlässt das Gerät nicht.** Die App wählt die Stationen selbst
  und fragt nur deren Nummern ab.
- **In der App:** Die Web-Oberfläche lädt das Wetter und gibt es über
  `GasDetector.setWeather` an beide Aufzeichnungs-Services (`TrackWeather`).
  Schläft sie im Hintergrund, gelten die letzten Werte, bis sie ablaufen.

## Warum ein eigenes Android-Plugin

Alle Gaskanäle haben dieselbe Characteristic-UUID und unterscheiden sich nur im
Deskriptor. `@capacitor-community/bluetooth-le` adressiert allein über die UUID
und käme immer nur an den ersten Kanal. Es liefert daher nur den Gerätedialog;
Verbindung und Aufzeichnung liegen im Plugin `GasDetector`.

`GasDetectorService` ist bewusst vom `RadiacodeForegroundService` getrennt: Beide
Geräte können gleichzeitig verbunden sein, und ein Fehler im neuen Teil kann die
Strahlenmessung nicht mitreißen. Beide können
auch gleichzeitig aufzeichnen („Strahlen- und Gasmessung" im Dialog), jedes in seine
eigene Ebene, weil Felder und Heatmap verschieden sind. Die Abtastrate gilt für beide,
Pause und Stopp auf der Karte und im Einsatz-Dashboard auch. „Beenden" in einer Benachrichtigung beendet nur die
Aufzeichnung dieses Service. Eine GPS-Spur läuft nur allein.

- Reißt die Verbindung ab, verbindet der Service nach 1,5/5/15/30 s neu, bis
  jemand trennt. Kam noch nie eine zustande, gibt er nach 5 Minuten auf.
- **Scheitert die Kopplung, versucht er es nicht erneut** — jeder Versuch öffnet
  den Systemdialog mit dem Zahlencode. Dasselbe gilt, wenn das Gerät beim ersten
  Verbinden keine Gaskanäle liefert. Den Grund zeigt die Seite an
  (`GasDetectorFailure`).
- Automatisch verbindet die App nur ein Gerät, das schon einmal verbunden war.
- GPS läuft nur während der Aufzeichnung, der Wake Lock nur mit Verbindung oder
  Aufzeichnung.
- Jeder Versuch hat einen eigenen Thread. So beendet „Trennen" auch einen
  wartenden Kopplungsdialog.
- Messwerte gibt er erst weiter, wenn alle Kanäle gelesen sind; ein halb
  gelesenes Gerät sähe aus, als fehlten Gase.
- „Trennen" in der Benachrichtigung schaltet auch das automatische Verbinden ab.

Auf iOS gibt es keinen Wake Lock. Solange nichts aufgezeichnet wird, wecken nur die
Meldungen des Geräts die App im Hintergrund. Reißt die Verbindung dort ab, kann das
neue Verbinden bis zum nächsten Öffnen warten. Während der Aufzeichnung hält der
Standort die App wach.

## Was wo läuft

| | Android- und iOS-App | Chrome/Edge | Safari |
| --- | --- | --- | --- |
| Anzeige | ja | ja | nein (kein Web Bluetooth) |
| Aufzeichnung | auch bei gesperrtem Bildschirm | nur bei offener Seite | nein |
| Automatisch verbinden | ja | nein | nein |
| Seriennummer | ja | nein, vom Browser gesperrt | nein |

Ältere App-Versionen kennen das Plugin nicht; die Seite fordert dann zum
Aktualisieren auf. Die iOS-App ist gebaut, aber mit keinem Gerät getestet
([ios-app.md](ios-app.md)).

## Ohne Gerät ausprobieren

In dev und lokal gibt es eine Simulation: „Simulation starten" auf der Seite
(oder `?gasDemo=1`) schaltet ein virtuelles X-am ein, der Knopf mit dem Kolben
auf der Karte eine virtuelle GPS-Position. Ein Radiacode gibt es ebenso. Alles
liegt in einem Fenster (`src/components/simulation/`), ist einzeln schaltbar und bleibt beim
Seitenwechsel aktiv, weil der Zustand außerhalb von React liegt.

- **Gasmessgerät** (`demoDevice.ts`): Werte je Gas, Sensor ohne Messwert, Akku,
  Gerätefehler, Reichweite. Die Alarmschwellen sind nur Beispielwerte.
- **Radiacode** (`radiacodeDemo.ts`): Dosisleistung, Spektrum mit Cs-137 oder
  Co-60, Akku, Reichweite. Das gemerkte echte Gerät bleibt unverändert.
- **Position** (`positionSimulation.ts`): Richtung, Geschwindigkeit,
  Genauigkeit, Marker auf der Karte ziehen. `PositionProvider` tauscht sie an
  einer Stelle aus. Sie gilt daher für alles, was die Position verwendet, auch
  für Radiacode- und GPS-Aufzeichnung und den geteilten Live-Standort.

Aufzeichnen schreibt echte Punkte, das Gerät heißt dort „X-am 2800
(Simulation)". **In der Produktion ist die Simulation gesperrt**
(`isSimulationAvailable`): Erfundene Daten dürfen nicht in einen echten Einsatz
gelangen. In der Android-App fehlt sie, weil dort native Services mit den echten
Sensoren aufzeichnen. Bluetooth selbst prüft sie nicht.

## Voraussetzungen am Gerät

Das Gerät braucht die Open-GATT-Lizenz des Herstellers und eingeschaltetes
Bluetooth. Ohne Lizenz fehlen die Gaskanäle, die Verbindung kommt nicht zustande;
die Android-App nennt die Lizenz als wahrscheinlichen Grund. Beim ersten Verbinden vergleicht man auf beiden
Geräten einen Zahlencode. Die Schnittstelle kann nur lesen: Die App kann weder
Alarme quittieren noch etwas verstellen.

## Nicht ins Repository

Das Repository ist öffentlich. Die Schnittstellenbeschreibung, Auszüge und
Bilder daraus, Lizenzschlüssel und Seriennummern gehören nicht hinein.

## Offen

Mit dem ersten echten Gerät zu prüfen:

- Kopplung und Wiederverbinden, auch nach Aus- und Einschalten des Geräts
- Schreibweise der Gase und Einheiten (`ch4`/`CH4`, `%UEG`/`%LEL`)
- wie oft das Gerät meldet und wie sich das auf den Akku auswirkt
- Verhalten bei Alarm, Kanalfehler und Wechsel der Einheit
