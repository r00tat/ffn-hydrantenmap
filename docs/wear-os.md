# Uhr-App (Wear OS)

Die Uhr-App ist eine **Fernbedienung für die Android-App**: Sie zeigt den am
Handy gewählten Einsatz und die Messwerte und steuert die Aufzeichnung. Nur die
GPS-Spur zeichnet die Uhr selbst auf. Mit einem iPhone funktioniert sie nicht:
Die Verbindung (Data Layer der Google Play-Dienste) gibt es dort nicht.

## Aufbau

| Ort | Inhalt |
| --- | --- |
| `capacitor/android/wear/` | App der Uhr (Kotlin, Compose) |
| `capacitor/android/wear-shared/` | Protokoll und Abtastregel, in beide Apps kompiliert |
| `…/einsatzkarte/wear/` | Handy: Anfragen der Uhr beantworten |
| `…/einsatzkarte/recording/` | Handy: eine Sicht auf die Aufzeichnung, egal welcher Service sie führt |
| `src/common/wearContext.ts`, `src/components/wear/` | Web: Kontext übergeben, Installationsknopf im Profil |

Beide Pakete brauchen **dieselbe App-ID und dieselbe Signatur**, sonst stellen
die Google Play-Dienste nichts zu. Die `versionCode` müssen sich unterscheiden:
Die Uhr bekommt den Wert des Handys plus 1.

## Verbindung

Die Uhr fragt (`MessageClient.sendRequest`), das Handy antwortet
(`WearRequestService`). Solange die Uhr-App sichtbar ist, fragt sie alle 2 s nach
dem Zustand; sonst läuft nichts und kostet keinen Akku. Der Service antwortet auch,
wenn die Handy-App geschlossen ist: Google startet dann den Prozess.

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
Audit-Log-Eintrag gibt es für nativ angelegte Ebenen und Spuren nicht.

## Radiacode und Gasmessung

Die Uhr startet sie nur, wenn das Gerät **bereits mit dem Handy verbunden** ist.
Die Punkte bekommen die Position des Handys. Die Abtastrate ist „normal".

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

## Installieren

Es gibt **einen** Eintrag im Play Store. Die Uhr bekommt die App nicht
automatisch mit: Der Knopf „Auf der Uhr installieren" im Profil öffnet den Play
Store auf der Uhr, dort tippt man auf „Installieren". Der Knopf erscheint nur bei
einer verbundenen Uhr.

Lokal: `./gradlew :wear:assembleDebug` und das APK mit `adb` auf die Uhr. Beide
Apps müssen mit demselben Schlüssel signiert sein, also beide Debug-Builds vom
selben Rechner.

## Veröffentlichen

`android-release.yml` baut beide Pakete. Die Uhr-App lädt es erst hoch, wenn die
Repository-Variable `WEAR_RELEASE_ENABLED` auf `true` steht: Ohne freigeschaltetes
Wear OS lehnt Play den ganzen Upload ab, auch den der Handy-App. Vorher in der
Play Console:

1. Erweiterte Einstellungen → Formfaktoren → Wear OS hinzufügen
2. Screenshots der Uhr hochladen und Wear OS in der Beschreibung erwähnen
3. Tester für den internen Test des Formfaktors eintragen
4. Richtlinien für Wear OS annehmen, damit Google die App prüft

Die Kanäle heißen in der API `wear:qa` (interner Test) und `wear:production`.

## Offen

Mit einer echten Uhr zu prüfen:

- Antwort bei gesperrtem Handy und geschlossener App
- Start der Gasmessung bei gesperrtem Handy
- GPS der Uhr mit ausgeschaltetem Display, Genauigkeit und Akkuverbrauch
- Installationsknopf und erster Upload über die Formfaktor-Kanäle

Geplant, noch nicht gebaut: Atemschutz (Restzeiten, Vibration, Druckabfrage),
Marker, Tagebuch und Sprachassistent, Kacheln und Zifferblatt-Symbole.
