# Alarm SMS

Die Alarm-SMS-Integration zeigt eingehende Alarmierungen der Feuerwehr an. Du siehst aktive und vergangene Alarme mit Details zu den alarmierten Funktionen und Teilnehmern.

## Funktionen

- Aktive Einsätze und vergangene Alarme anzeigen
- **Details pro Alarm** Titel, Alarmzeit, Endzeit, Ersteller, Gruppen
- **Funktionen und Teilnehmer mit farbcodierten Chips** z.B. AT (Atemschutz), GF (Gruppenführer)
- Teilnehmer nach Funktion filtern (Chip anklicken)
- Alarmort auf eingebetteter Karte anzeigen
- **Integration beim Erstellen neuer Einsätze** Automatische Datenübernahme aus Alarm-SMS-Alarmen

## Anleitung

### Alarme anzeigen

1. Im Menü auf "Alarm SMS" klicken
2. Seite zeigt "Aktive Einsätze" und "Vergangene Alarme"

### Alarm-Details lesen

1. Jede Alarmkarte zeigt: Titel, Alarmzeit, Endzeit, Ersteller, beteiligte Gruppen

### Funktionen und Teilnehmer ansehen

1. Farbige Chips zeigen Funktionstypen wie AT (Atemschutz), GF (Gruppenführer) mit Teilnehmeranzahl
2. Auf Chip klicken filtert die Teilnehmerliste nach dieser Funktion

### Alarm-Karte ansehen

1. Wenn der Alarm Koordinaten hat, wird der Alarmort auf einer eingebetteten Karte angezeigt

### Alarm bei Einsatz-Erstellung nutzen

1. Beim Anlegen eines neuen Einsatzes: wenn die Gruppe Alarm-SMS-Zugangsdaten hat, erscheint ein Dropdown mit aktuellen Alarmen
2. Alarm auswählen übernimmt automatisch die Einsatzdaten
3. Kommen zum selben Einsatz mehrere Alarmierungen (z.B. über Sirene und SA oder eine Nachalarmierung), werden sie gemeinsam ausgewählt: Alarme, die höchstens 15 Minuten auseinanderliegen und sich nicht widersprechen, gehören zusammen
4. Gibt es zu einer dieser Alarmierungen schon einen Einsatz, erscheint der Hinweis „Diese Alarmierung gehört vermutlich zum Einsatz …“. Mit „Zu … hinzufügen“ wird die Alarmierung dort angehängt, statt einen zweiten Einsatz anzulegen

:::info
Wurde fälschlich zusammengeführt, kannst du einen Alarm im Einsatz-Dialog wieder abwählen.
:::

:::info
Tipp: Die Alarm-SMS-Zugangsdaten werden pro Gruppe im Admin-Bereich konfiguriert.
:::

:::warning
Hinweis: Ohne hinterlegte Zugangsdaten für die aktuelle Gruppe werden keine Alarme angezeigt.
:::
