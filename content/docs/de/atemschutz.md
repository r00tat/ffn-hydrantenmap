# Atemschutzüberwachung

Zeitkontrolle der Atemschutztrupps im Einsatz: auf der Seite **Atemschutzüberwachung**<!-- not-ios -->, im Widget am Handy und auf der Uhr (Wear OS)<!-- /not-ios --><!-- ios --> und im Widget<!-- /ios -->. Überall gelten derselbe Ablauf und dieselben Status.

## Ablauf und Status

![Ablauf eines Trupps: Einsatzbereit, Im Einsatz, Pause, Einsatz beendet, Abgemeldet](/docs-assets/diagrams/atemschutz-ablauf-de.png)

- **Einsatzbereit** Der Trupp ist ausgerüstet und wartet auf den Auftrag. Es läuft noch keine Zeit
- **Im Einsatz** Ab dem Start laufen Zeitkontrolle und Warnungen
- **Pause** Der Lungenautomat ist abgeschlossen. Restzeit und Warnungen ruhen bis „Fortsetzen“
- **Einsatz beendet** Der Trupp ist zurück und rüstet sich neu aus. Erst danach „Wieder einsatzbereit“ wählen
- **Abgemeldet** Der Trupp steht nicht mehr zur Verfügung

### Abmelden oder an den ASSP übergeben

- **Trupp abmelden** Der Trupp ist fertig und wird nicht mehr eingeteilt, auch nicht am Atemschutzsammelplatz (ASSP)
- **An den ASSP übergeben** Der Trupp bleibt verfügbar. Der ASSP versorgt ihn, hält ihn bereit und teilt ihn wieder einer Einheit zu

Ein Trupp kann bei der Einheit (Seite Atemschutzüberwachung<!-- not-ios -->, Handy oder Uhr<!-- /not-ios -->) oder gleich beim ASSP (Seite Atemschutzsammelplatz) erfasst werden. Beim ASSP erfasste Trupps werden zuerst mit **Einer Einheit zuteilen** übergeben.

Der ASSP wird nur bei größeren Einsätzen gebraucht und ist für die Logistik zuständig. In den Einsatz schickt den Trupp immer der Gruppenkommandant der Einheit, nie der ASSP. Beides geht aus „Einsatzbereit“ und „Einsatz beendet“, nicht während des Einsatzes.

## Warnung auf jeder Seite

Ist eine Warnung fällig, erscheint sie oben auf **jeder** Seite der Einsatzkarte, mit Ton und Vibration. Der Ton wiederholt sich jede Minute, ab dem Rückzugszeitpunkt alle 30 Sekunden, bis du **Quittieren** antippst.

- Gewarnt wird für die Trupps deiner Einheit („Meine Einheit“) und für Trupps, die du selbst erfasst oder übernommen hast
- Quittieren gilt nur für dieses Gerät und nur für diese Warnung. Die nächste meldet sich wieder
- Browser erlauben Ton erst, nachdem du die Seite einmal angetippt hast. Fehlt das, steht es in der Warnung
- Ein Antippen der Warnung öffnet die Atemschutzüberwachung

## Anleitung

### Trupp führen

1. Einsatz auswählen und die **Atemschutzüberwachung** öffnen
2. **Trupp erfassen**<!-- not-ios --> (auf der Uhr **Neuer Trupp**)<!-- /not-ios -->. Kein Feld ist Pflicht, der Name „Trupp 1“, „Trupp 2“ und so weiter ist schon eingetragen
3. **Anlegen und starten …** antippen, den Druck angeben und **Einsatz starten**. Mit **Speichern** bleibt der Trupp einsatzbereit und lässt sich später starten. Feuerwehr, Namen und Einheit kannst du jederzeit über den Stift am Trupp ergänzen
4. Meldungen erfassen: **Druckabfrage**, **Ziel erreicht**, **Pause**, **Rückmarsch**. Die Druckabfrage beginnt mit dem geschätzten Druck: mit dem gemeldeten vergleichen und bei Bedarf ändern
5. Wenn der Trupp herauskommt: **Einsatz beenden**
6. Nach dem neuerlichen Ausrüsten: **Wieder einsatzbereit**. Sonst **An den ASSP übergeben** oder **Trupp abmelden**

<!-- not-ios -->
### Auf der Uhr

1. In der Uhr-App **Atemschutz** öffnen
2. **Neuer Trupp** antippen. Namen sind nicht nötig, der Trupp heißt „Trupp 1“, „Trupp 2“ und so weiter
3. Druck mit − und + oder der Krone einstellen und **Starten** antippen. Nach oben wischen zeigt **An den ASSP übergeben** und **Trupp abmelden**
4. Jede Meldung wird vor dem Speichern bestätigt. Vorgeschlagen ist der geschätzte Druck: mit dem gemeldeten vergleichen, bei Bedarf ändern und **Speichern**. Hat der Trupp keinen Druck gemeldet, nach oben wischen und **Ohne Druck** antippen (nicht bei der Druckabfrage)

„Stand“ zeigt, von wann die Daten sind. Er springt nur weiter, wenn sich bei den Trupps etwas ändert. **Aktualisieren** holt den Stand neu vom Server; dafür braucht das Handy Netz.

Namen und Feuerwehr lassen sich später auf der Seite nachtragen. Für den schnellen Zugriff gibt es die Kachel und die Zifferblatt-Verknüpfung **Atemschutzüberwachung**.

:::warning
Die Warnungen der Uhr sind nicht minutengenau und ersetzen die Atemschutzüberwachung nicht.
:::
<!-- /not-ios -->
