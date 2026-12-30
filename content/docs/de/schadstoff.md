# Schadstoff

Die Schadstoffdatenbank enthält Informationen zu gefährlichen Stoffen und deren Handhabung im Einsatzfall.

![Schadstoffdatenbank](/docs-assets/screenshots/schadstoff.png)

## Funktionen

- Gefahrstoffe nach UN-Nummer suchen
- Gefahrstoffe nach Stoffnamen suchen
- Sicherheitsdatenblätter (ERICards) abrufen via externer Link zu ericards.net
- **Schutzanzug-Parameter einsehen** Resistenzgrad, Zeitliche Resistenz, Beschädigung
- Strahlenschutz-Rechner (eigener Tab)
- **Energiespektrum-Analyse (eigener Tab)** Gamma-Spektroskopie
- Gasmessung mit einem Dräger X-am über Bluetooth

## Anleitung

### 1. Gefahrstoff suchen

1. Schadstoffdatenbank Tab öffnen
2. UN-Nummer ODER Stoffname eingeben
3. Suche Button klicken
4. Ergebnisliste durchsehen

:::info
Tipp: Du kannst entweder nach UN-Nummer (z.B. 1203 für Benzin) oder nach Stoffname suchen.
:::

### 2. Ergebnisse lesen

1. Jede Karte zeigt: UN-Nummer, Name, Schutzanzug-Parameter mit Resistenzgrad, zeitlicher Resistenz und Beschädigung

### 3. ERICards aufrufen

1. Button "Ericards" auf der Ergebniskarte klicken
2. Externes Fenster öffnet sich mit vollständigem Sicherheitsdatenblatt

:::info
Tipp: Die ERICards (Emergency Response Intervention Cards) enthalten detaillierte Einsatzhinweise für Ersthelfer.
:::

### 4. Strahlenschutz nutzen

1. Tab "Strahlenschutz" wählen
2. Quadratisches Abstandsgesetz, Schutzwert, Aufenthaltszeit, Dosisleistung aus Nuklidaktivität oder Einheitenumrechnung berechnen

:::info
Die vollständige Anleitung mit Formeln, Beispielen und Hinweisen zu den Referenzwerten findest du unter [Strahlenschutz](/docs/strahlenschutz).
:::

### 5. Energiespektrum analysieren

1. Tab "Energiespektrum" wählen
2. Gamma-Spektroskopie-Daten erfassen und Nuklide identifizieren

:::info
Eine detaillierte Anleitung zur Peak-Erkennung, Nuklid-Identifikation und Bedienung der Chart-Ansicht findest du unter [Energiespektrum](/docs/energiespektrum).
:::

### 6. Gasmessung mit dem Dräger X-am

1. Am Messgerät Bluetooth einschalten
2. Im Menü "Gasmessung" öffnen und **Verbinden** drücken
3. Beim ersten Mal den Zahlencode auf beiden Geräten vergleichen und bestätigen
4. Zum Aufzeichnen auf der Karte den Aufnahme-Knopf drücken (auch im Widget "Gasmessung" unter **Details** des Einsatzes) und "Gasmessung (Dräger X-am)" wählen. Mit "Strahlen- und Gasmessung (Radiacode und X-am)" zeichnen beide Geräte gleichzeitig auf, jedes in seine eigene Ebene
5. Mit **Ins Einsatztagebuch** die aktuellen Messwerte samt Standort in einen neuen Tagebucheintrag übernehmen, prüfen und speichern. Fehlt der Standort, etwa im Gebäude, trägst du den Messort selbst ein. Der Knopf ist gesperrt, solange kein aktueller Messwert vorliegt. Auf der Seite "Strahlenmessung" (Radiacode) gibt es ihn ebenso

In der App läuft die Aufzeichnung bei gesperrtem Bildschirm weiter. Am Computer brauchst du Chrome oder Edge, und die Seite muss offen bleiben. Im Browser auf iPhone und iPad geht es nicht.

:::warning
Die Anzeige ersetzt nicht den Alarm am Gerät. Über Funk können Werte und Alarme verspätet oder gar nicht ankommen.
:::

:::info
Das Messgerät braucht die Open-GATT-Lizenz von Dräger. "Kein gültiger Messwert" bedeutet nicht 0, sondern dass kein aktueller Wert vorliegt.
:::
