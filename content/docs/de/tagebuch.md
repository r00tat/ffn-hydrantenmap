# Einsatztagebuch

Das Einsatztagebuch dokumentiert alle wichtigen Ereignisse während eines Einsatzes in chronologischer Reihenfolge. Es dient als lückenlose Aufzeichnung aller Meldungen, Befehle und Rückfragen im Einsatzverlauf.

![Einsatztagebuch](/docs-assets/screenshots/tagebuch.png)

## Funktionen

- Einträge erstellen mit automatischem Zeitstempel
- **Eintragsarten: M (Meldung), B (Befehl), F (Frage)** Klassifizierung nach dem Stabsarbeits-Schema
- **Von/An Felder für Absender und Empfänger** Dokumentiert die Kommunikationswege im Einsatz
- Automatische Nummerierung der Einträge
- **Chronologische Timeline mit Sortierung** Sortierbar nach Nummer, Zeit, Art und Eintrag
- **Automatische Einträge für Fahrzeuge und Einheiten** Alarmierung, Eintreffen und Abrücken werden automatisch aus den Daten der Fahrzeuge und taktischen Einheiten generiert, samt Stärke bzw. Besatzung und ATS
- **KI-gestützte Zusammenfassung** Automatische Zusammenfassung des gesamten Einsatzes basierend auf allen Tagebucheinträgen
- **Suchen und „Nur offene“** Findet Einträge nach Text und zeigt Befehle und Fragen, die noch nicht erledigt sind
- **Mit einem Klick erledigt** Der Haken am Ende der Zeile setzt die Uhrzeit. Offene Befehle und Fragen haben links eine orange Kante, Erledigtes eine grüne
- CSV-Export des Tagebuchs
- Einträge bearbeiten und löschen

## Anleitung

### Eintrag erstellen

Am Desktop steht ein Inline-Formular direkt in der Tabelle zur Verfügung. Auf Mobilgeräten nutzt du den FAB (Floating Action Button) unten rechts.

1. Die Nummer wird automatisch vergeben und muss nicht eingegeben werden
2. Wähle die Art des Eintrags: **M** (Meldung), **B** (Befehl) oder **F** (Frage)
3. Fülle die Felder **Von** und **An** aus (Absender und Empfänger). Beim Antippen erscheinen Vorschläge: Einsatzleiter, Einsatzleitung, LSZ, zuletzt Genannte sowie Einheiten und Fahrzeuge des Einsatzes. Freier Text geht ebenso
4. Gib den **Namen** ein - das ist der Haupttext des Eintrags
5. Optional: Ergänze eine **Beschreibung** mit zusätzlichen Details
6. Klicke auf den Button, um den Eintrag zu speichern

Messwerte von Radiacode und Dräger X-am übernimmst du auf den Seiten "Strahlenmessung" und "Gasmessung" mit **Ins Einsatztagebuch**.

:::info
Tipp: Die Eintragsarten folgen dem Stabsarbeits-Schema: M = Meldung (Information), B = Befehl (Anweisung), F = Frage (Rückfrage).
:::

### Suchen, filtern und erledigen

1. Gib oben unter **Suchen** ein oder mehrere Wörter ein. Gesucht wird in Nummer, Datum, Von, An, Eintrag und Beschreibung
2. **Nur offene** zeigt Befehle und Fragen ohne Erledigt-Vermerk. Meldungen zählen nicht dazu
3. Klicke auf den Haken am Ende der Zeile, um einen Eintrag als erledigt zu markieren. Daneben steht dann die Uhrzeit in Grün; ein Klick darauf nimmt den Vermerk zurück. Das geht auch im Tagebuch-Widget auf der Seite **Details** und am Computer in der Seitenleiste der Karte. Ein Klick auf den Eintrag selbst öffnet ihn dort zum Bearbeiten

Der CSV-Export enthält immer alle Einträge, auch wenn ein Filter gesetzt ist.

### Einträge sortieren

1. Klicke auf eine Spaltenüberschrift (Nummer, Zeit, Art oder Eintrag). Am Handy wählst du sie unter **Sortieren nach**
2. Ein Pfeil zeigt die aktuelle Sortierrichtung an (aufsteigend oder absteigend)
3. Erneutes Klicken auf dieselbe Spalte kehrt die Sortierrichtung um

### KI-Zusammenfassung erstellen

1. Klicke auf den Button "Zusammenfassung" in der Toolbar
2. Die KI analysiert automatisch alle Tagebucheinträge und generiert eine Zusammenfassung des gesamten Einsatzes

### Als CSV exportieren

1. Klicke auf den Download-Button in der Toolbar
2. Die CSV-Datei mit allen Tagebucheinträgen wird heruntergeladen

### Eintrag bearbeiten oder löschen

1. Klicke auf das Bearbeiten-Symbol neben dem gewünschten Eintrag, um ihn zu ändern
2. Klicke auf das Löschen-Symbol, um einen Eintrag zu entfernen

:::info
Tipp: Fahrzeug-Zeitstempel (Alarmierung, Eintreffen, Abrücken) werden automatisch als Tagebucheinträge generiert. Du musst diese nicht manuell anlegen.
:::

Diese automatischen Einträge sind kein eigenes Dokument, sondern werden aus den Zeiten des Fahrzeugs bzw. der Einheit abgeleitet. Ihr Bearbeiten-Symbol öffnet deshalb den Dialog des Fahrzeugs bzw. der Einheit: Dort änderst du Alarmierung, Eintreffen, Abrücken oder die Stärke, und der Eintrag passt sich an. Wird die Zeit gelöscht, verschwindet der Eintrag. Ein Löschen-Symbol gibt es hier nicht – es würde das ganze Fahrzeug löschen.
