# Einsatz-Dashboard

Die Seite `/einsatz/<id>/details` (und `/details` für den aktuellen Einsatz) ist ein
Dashboard aus Widgets, das jeder Benutzer selbst anordnet. Die Benutzerdoku steht in
[content/docs/de/einsaetze.md](../content/docs/de/einsaetze.md).

## Aufbau

| Teil | Ort |
| --- | --- |
| Widgets mit Größen, Vorlagen, Verschieben, Lesen und Speichern (reine Logik) | [src/common/firecallDashboard.ts](../src/common/firecallDashboard.ts) |
| Anordnung des Benutzers laden und speichern | [src/hooks/useFirecallDashboard.ts](../src/hooks/useFirecallDashboard.ts) |
| Seite, Kopf, Bearbeitungsmodus | [src/components/firecallDashboard/](../src/components/firecallDashboard/) |
| Titel, Link, Inhalt und Verfügbarkeit je Widget | [widgetCatalog.tsx](../src/components/firecallDashboard/widgetCatalog.tsx) |
| Die Widgets | [widgets/](../src/components/firecallDashboard/widgets/) |

`EinsatzDetails.tsx` lädt das Dashboard nur im Browser: Das Karten-Widget braucht Leaflet,
und das verträgt kein Rendern am Server.

## Größen

- **S** ist eine Zelle: eine Zahl und der nächste Handgriff.
- **M** sind zwei mal zwei Zellen: eine kurze Liste mit Aktionen je Zeile.
- **L** ist die volle Breite mit dem ganzen Abschnitt, also derselben Komponente wie auf
  der Seite dazu.

Der Pfeil klappt ein kleines Widget an Ort und Stelle auf seine größte Größe auf. Das wird
nicht gespeichert. Es bleibt dabei dieselbe Komponente, damit ein offener Dialog und
laufende Eingaben das überleben.

Freies Platzieren gibt es bewusst nicht. Reihenfolge und Größe reichen für Handy und PC
mit einer gemeinsamen Anordnung, ein Raster mit Koordinaten bräuchte je Bildschirmbreite
eine eigene. Kleine Widgets füllen die Lücken neben großen (`grid-auto-flow: dense`),
deshalb kann die sichtbare Reihenfolge leicht von der gespeicherten abweichen.

## Speicherung

`userSettings/{uid}.firecallDashboard` enthält `{ template, widgets? }`, eine Anordnung je
Benutzer für alle Einsätze und Geräte.

- `widgets` fehlt, solange die Vorlage unverändert ist. So kommen spätere Änderungen an
  einer Vorlage bei allen an, die nichts angepasst haben.
- Geschrieben wird mit `mergeFields`, nicht mit `merge: true`. Sonst bliebe die alte Liste
  stehen, wenn jemand zur Vorlage zurückkehrt.
- Die Widget-IDs sind gespeichert und zugleich Anker der Seite
  (`#kostenersatz-section`). Sie werden **nie umbenannt**.
- Unbekannte IDs bleiben in der Liste und werden nur nicht angezeigt. Sonst löschte ein
  Gerät mit alter App-Version beim Speichern die neuen Widgets.
- Ebenso bleibt ein Widget gespeichert, das gerade nicht verfügbar ist, etwa Kostenersatz
  bei einem Einsatz einer anderen Gruppe.
- Gäste eines Freigabelinks sehen immer die Standard-Vorlage und können nichts anpassen.

Was verfügbar, aber nicht angeordnet ist, steht unten unter „Weitere Bereiche" als
zugeklappter Abschnitt. So geht durch das Anpassen keine Funktion verloren. Zugeklappt
lädt ein Abschnitt nichts.

## Der richtige Einsatz

Der Provider fällt auf den neuesten Einsatz zurück, solange ein anderer lädt oder wenn es
ihn nicht gibt. Das Dashboard schreibt mit einem Tipp, es darf deshalb nie den falschen
zeigen: `useDashboardFirecall` wartet, bis die ID zur Adresse passt, und meldet sonst
„Einsatz nicht gefunden".

`patchFirecall` schreibt nur die geänderten Felder und protokolliert im Audit-Log.
`undefined` löscht Eintreffen oder Abrücken, bei allen anderen Feldern wird es
übergangen. Beim Datum wäre Löschen fatal: Alle Listen sortieren danach, der Einsatz
verschwände aus ihnen.

## Atemschutzüberwachung

Alles, was die Seite der Überwachung kann, geht auch im Widget: Trupp erfassen, Einsatz
starten, Druckabfrage, Ziel erreicht, Pause, Rückmarsch, beenden, übergeben. Beide
verwenden dieselben Dialoge und Schreibvorgänge (`useTruppDialogs`), es gibt keine zweite
Rechenlogik.

- **Inventar:** Sobald es Trupps gibt, lädt auch das kleine Widget die Geräte. Aus ihnen
  folgt der angenommene Flaschensatz und damit die Restzeit. Sie muss dieselbe sein wie
  auf der Seite.
- **Warnungen:** Das Widget warnt nur, wenn an diesem Gerät eine Einheit eingestellt ist
  oder der Benutzer einen Trupp überwacht, und zwar mit genau der Liste der Seite
  (`truppsToWatch`). Die geplanten Benachrichtigungen des Geräts werden immer als Ganzes
  ersetzt, eine andere Liste löschte die der Seite.
- **Modul aus:** Laufende Trupps bleiben sichtbar und lassen sich beenden, neue nicht
  anlegen.

## Besatzung und Zusagen

Die Zusagen lädt die Seite einmal für alle Widgets, im Takt von `alarmRefreshMs`, aber nur
bis drei Stunden nach der Alarmierung. Jede Abfrage kostet einen Serveraufruf, und danach
sagt niemand mehr zu. Die Besatzung wird auch im kompakten Widget mit den Zusagen
abgeglichen (`useCrewAlarmSync`), sonst bliebe sie leer, bis jemand die Einteilung öffnet.

## Messgeräte

Die Widgets „Gasmessung (X-am)" und „Strahlenmessung (Radiacode)" verwenden dieselbe
Verbindung wie die Messseiten, sie liegt in den Providern der App und überlebt den
Seitenwechsel.

- **Live-Werte** hat nur das Gerät, das per Bluetooth verbunden ist. Alle anderen sehen den
  letzten aufgezeichneten Messpunkt je Messgerät und Ebene (`latestMeasurements`), immer mit
  Datum und Uhrzeit, damit ein alter Wert nicht wie ein aktueller aussieht.
- Ein Live-Wert, der älter als 15 Sekunden ist, wird zu „–" (`STALE_AFTER_MS`).
- **Aufzeichnen** läuft über `useRecordingControl`, denselben Hook wie der Aufnahme-Knopf der
  Karte. Stoppen und Pausieren gelten deshalb auch hier für alle laufenden Aufzeichnungen.

## Risikoobjekte, Drive und KI-Assistent

- **Risikoobjekte:** Liegt das Widget nicht auf dem Dashboard, stehen Treffer wie früher über
  den Widgets. Niemand soll einen Plan übersehen, weil er das Widget nicht kennt. Unter
  „Weitere Bereiche" fehlt es deshalb.
- **Fotos im Google Drive** sind ein eigenes Widget und nicht mehr Teil der Anhänge. In der
  Standard-Vorlage liegt es nicht, denn jedes Anzeigen fragt den Server und das Drive.
- **KI-Assistent:** derselbe Knopf und dieselbe Texteingabe wie auf Karte und `/ai`, nur mit
  Schreibrecht. Aufklappen unterbricht ein Gespräch nicht, „Anpassen" und das Verlassen der
  Seite beenden es.

## Neues Widget

1. ID und Größen in `WIDGET_SIZES`, die erste Größe gilt beim Hinzufügen.
2. Komponente unter `widgets/` mit `WidgetProps`. Die Größe kommt als `size`, Knöpfe im
   Kopf über `WidgetActions`, den Einsatz liefert `useDashboard()`.
3. Eintrag in `WIDGETS` und, falls nötig, eine Bedingung in `useWidgetAvailability`.
4. Titel unter `firecallDashboard.widgets` in beiden Sprachen.

Schreiben darf ein Widget nur bei `canWrite`. Ein fehlender Wert ist „–" und nie 0. Stürzt
ein Widget ab, fängt `WidgetErrorBoundary` das ab, die übrigen laufen weiter.
