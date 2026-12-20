# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Einsatzkarte (operations map) for Freiwillige Feuerwehr Neusiedl am See - a PWA for authenticated users to view fire hydrant locations, manage Lageführung (situation management), Einsatztagebuch (operational diary), vehicle tracking, and hazmat database.

## Vertiefende Dokumentation

Diese Datei enthält die Regeln, die immer gelten. Der Hintergrund zu einzelnen
Themen steht in `docs/` und ist **erst zu lesen, wenn an der Stelle gearbeitet
wird** — dort steht jeweils das „warum", das sich aus dem Code nicht ableiten lässt:

| Dokument | Wann lesen |
| --- | --- |
| [docs/build-und-toolchain.md](docs/build-und-toolchain.md) | TypeScript 6/7 parallel, Turbopack-Cache, Android-Build (JDK 21) |
| [docs/internationalisierung.md](docs/internationalisierung.md) | Neue UI-Strings, Message-Kataloge `messages/{de,en}.json`, Namespaces und Schlüsselkonventionen, `useTranslations`/`getTranslations`, `renderWithIntl` in Tests, Markdown-Doku unter `content/docs/` |
| [docs/deployment.md](docs/deployment.md) | Cloud Run, Terraform, Traffic-Tags, Rollback, Projekt-Basis |
| [docs/releases.md](docs/releases.md) | Ein Release erstellen |
| [docs/service-worker-pwa.md](docs/service-worker-pwa.md) | Änderungen unter `src/worker/`, Push, Precaching, App-Shell für den Kaltstart ohne Netz (Cache je Build, Vorwärmen, Vorlage für Einsatzseiten, Rückfallseite `/offline`) |
| [docs/startbildschirm.md](docs/startbildschirm.md) | Shortcuts und Widgets der Android-App: Pfad statt Adresse (`START_PATH`), Startaktionen `?start=assistant`/`?start=diary` und warum der Parameter sofort aus der Adresse verschwindet, Auftrag über `pendingRequest` (Assistent in zwei Stufen wegen Bearbeitungsmodus), Zielkatalog in drei Kopien und sein Test, Einstellungen unter den ersten vier Shortcuts und warum keine statischen Shortcuts entfernt werden, Schnellstart-Widget mit dem ganzen Menü aus der Web-App (Rechte, Sprache, Symbole als SVG-Pfade, ganzer Punkt gespeichert), Einsatz-Status (jüngster Einsatz, Stand aus der App oder nativ aus Firestore, native Anmeldung nur nach Google-Login, kein Push, 24 h als laufend, Chronometer), natives FCM für Daten-Widgets (Registrierung je Installation in `widgetDevice`, Versand mit Prüfung des Zugriffs, `revoked`, 4 KB), Aufträge aus Widget-Popups über die Web-App (`WidgetActionBus`, Zeitlimit und Start der App, `WidgetActionRunner`, keine doppelte Ausführung), Atemschutz-Widget (Stand für Server und App gleich, Versand aus der Warnungsplanung und dem Cron, Chronometer und Farbwechsel ohne Netz, Reihenfolge der Pushes, Knöpfe über `useTruppActions`), Zusagen-Widget (jüngster Einsatz der Gruppen, `groups` an der Registrierung, Kette über Cloud Tasks `zusagen-tick` mit 10 s/30 s/20 min, Einteilen und Vorschlag ohne Rückgängig, Schreiblogik in `crewWrites.ts`, unsichtbare Activity für Vorschlag/Aktualisieren), Fahrzeug anheften, Plugin-Prüfung für ältere Apps |
| [docs/auth-und-origins.md](docs/auth-und-origins.md) | Basis-URL, WebAuthn-Origins, Cron-Aufrufer |
| [docs/api-keys.md](docs/api-keys.md) | API-Keys des Firebase-Projekts: warum der Browser-Key öffentlich ist und Referrer nicht schützen, die begründete Freigabeliste je Key, die drei Android-SHA-1 und ihre Verteilwege, App-Check-Erzwingung für Gemini unter `firebaseml` statt `firebasevertexai`, Debug-Token lokal, Drift-Prüfung |
| [docs/berechtigungen.md](docs/berechtigungen.md) | Gruppenrollen und Rechte: Rechte-Katalog und Rollen (`gruppenadmin`, `geraetemeister`, `bekleidungswart`, `kostenersatz`, `kennzeichenabfrage`) in `src/common/permissions.ts`, warum Rechte und nicht Rollen geprüft werden, was jedes Mitglied ohne Recht darf, globaler Admin und Einsatz-Gast außerhalb der Gruppenrollen, wer was vergibt (Teilmengenregel), Gruppenhierarchie (`parentId`, Elterngruppen werden beim Vergeben mitgeschrieben, nicht ausgewertet), Ablage `groupRoles`/`groupPerms`/`permsAny` am Benutzerdokument, Mitgliedschaft im Claim gegen Fachrechte per `get()`, `writeUserRoles` als einziger Schreibweg, Katalogänderung und Neuableitung, Guards (`actionPermissionRequired`, `actionFirecallPermissionRequired`) und Hooks (`useCan`), Kostenersatz je Gruppe samt Berechnungen am Einsatz, Kennzeichenabfrage als Recht und einmaliger Umzug des ÖBFV-Tokens, Migrationsseite `/admin/berechtigungen` und Zeitfenster nach dem Deploy, Offline-Zwischenspeicher der Anmeldung, Heimatgruppe (`homeGroup`) als Vorauswahl der Gruppenseiten |
| [docs/audit-log-und-wiederherstellen.md](docs/audit-log-und-wiederherstellen.md) | Audit-Log und Wiederherstellen: weiches Löschen und welche Aktion protokolliert wird (`auditActionForUpdate`), Vorzustand aus dem lokalen Cache, warum jeder Eintrag bereinigt wird (kein `ignoreUndefinedProperties` im Browser), `deletedWithLayer` beim Löschen einer Ebene, die drei Wege zum Wiederherstellen (gelöschte Elemente für Admins, Verlauf-Snapshot, Audit-Log) und wann ersetzt bzw. zusammengeführt wird, bekannte Lücken |
| [docs/bug-reports.md](docs/bug-reports.md) | Bug-Report-Dialog, Verlauf, Lösung und Sichtbarkeit (`internal`/`reporter`), „Meine Meldungen“, Benachrichtigung des Melders, MCP-Zugriff, Screenshot-Aufnahme |
| [docs/tastenkuerzel.md](docs/tastenkuerzel.md) | Tastenkürzel: Katalog in `src/common/hotkeys.ts` und `useHotkey`, warum je Gerät im localStorage, Listener in der Capture-Phase, wann einfache Tasten ruhen (Eingabefeld, offenes Modal), Alt auf dem Mac über die physische Taste, Satzzeichen ohne Umschalt, der zuletzt angemeldete Handler gewinnt, gemeinsamer Dialog für Tagebuch-/Geschäftsbuch-Einträge, Marker ohne Dialog, globale Suche und Übergabe an Karte bzw. Tagebuch ohne Query |
| [docs/ai-sprachassistent.md](docs/ai-sprachassistent.md) | Sprach-Assistent auf der Karte: Live-Gespräch gegen Einzelaufruf, warum der Kartenkontext zu Beginn hinausgeht und nicht am Ende, warum die Sitzung ein ganzes Gespräch lang lebt, warum die Mikrofonblöcke gesammelt werden, warum nicht `startAudioConversation`, warum die Verbindung ohne Firebase-SDK gebaut ist, kurzlebige Tokens und was darin festgenagelt ist, Tageskontingent, Rückfall, Abschrift, Werkzeuge außerhalb der Karte (Fahrtenbuch per Server Action, Atemschutztrupps im Browser), wann Werkzeuge zusammengelegt werden (`createMarker` mit `kind`, `calculateStrahlenschutz` mit `formel`), was das Modell von einem Element sieht und ändern kann (Richtung bei `nearItem`, Drehung, Felder je Typ), Ebenen und Messwerte per Sprache (aktive Ebene, Einheitenumrechnung, Himmelsrichtung vom letzten Messpunkt), Ebenen anlegen und ändern samt Datenfeldern (`editLayer`: Schlüssel, Einheit bei vorhandenen Werten, Formelprüfung), warum der Kontext nur ein Überblick ist und Details über `findItems` kommen, Gedächtnis über das Gespräch hinaus (Notizen per `remember`, Protokoll des vorigen Gesprächs, warum localStorage je Gerät und warum erst am Ende gespeichert) |
| [docs/fahrtenbuch.md](docs/fahrtenbuch.md) | PDF-Export, Wochenbericht, Fahrzeug-Cache, eine Fahrt diktieren (Sprach-Assistent), Einsatzbezug und Freigabe-Link, Personennamen, Duplikatsprüfung, Änderungsrecht an einer Fahrt, Personen-Benutzer-Zuordnung, Zeiten beim Zweckwechsel, Mangel-Bilder, Gerätemeister-Rolle und welches Recht welche Aufgabe verlangt (Rollen allgemein: docs/berechtigungen.md), Fahrzeugkategorie und Anzeigereihenfolge |
| [docs/blaulicht-sms.md](docs/blaulicht-sms.md) | Mehrere BlaulichtSMS-Alarme zu einem Einsatz: woher Doppelalarme kommen (Alarmweg Sirene/SA, Nachalarmierung als Freitext), warum das Zeitfenster von 15 Minuten entscheidet und der Text nur Widersprüche zeigt (kein fester Segmentaufbau), Gegenbelege Ort (nur zwei LSZ-Texte, 1 km) und Art (Brand/Technik/Schadstoff ohne gemeinsames Ortswort), Hauptalarm für Name und Beschreibung, Anhängen an einen bestehenden Einsatz über `POST /api/einsatz` (`addedAlarmIds`) und im Einsatz-Dialog |
| [docs/monitor-einbindung.md](docs/monitor-einbindung.md) | Monitor im BlaulichtSMS-Dashboard (`/monitor/<token>`) und Fahrzeugeinteilung am Tablet (Abschnitt `einteilung`): Monitor-Links unter der Gruppe (`gruppe.manage`), Konfiguration Karte/Details, Kopfleiste ein/aus und Sprache je Link, Monitor als Nur-Lese-Gast des aktuellen Einsatzes statt eigenem Recht, Sitzung ohne NextAuth im iframe, `frame-ancestors` statt `X-Frame-Options`, Anfahrt mit Zwischenspeicher, Vorschau mit eigenem Konto, Einteilung per Schaltflächen |
| [docs/einteilung-vorschlag.md](docs/einteilung-vorschlag.md) | Einteilungsvorschlag in der Fahrzeugeinteilung: BlaulichtSMS als einzige Quelle der Berechtigung bis auf eigene Kürzel nur in der Einsatzkarte (`zusatzQualifikationen`, TEC), Stufen nur bei bestimmten Ausrückeordnungen (`dispatchOrderIds`, ID am Einsatz), Anforderungen ohne Funktion (Technik am RLF, Person bleibt FM), Katalog aus den Alarmen und Kürzel von Hand („noch in keinem Alarm"), Rang der Qualifikation gegen Rang der Person (`qualifikationRang`) und Reihenfolge der Stufen, Rang 1–100 mit Vorgabe 50, Rang „FM“ für die Sitzplätze, Gleichstand per Zufall beim Knopf, Ablauf als Dialog in der Einteilung, Regeln in `groupConfig/einteilung` (Stufen, einmal je Einsatz mit Fahrzeug-Vorzug und Rückfall auf das erste Fahrzeug der Ausrückeordnung, „ersetzt" als Liste mit Vorrang (überörtlich EL statt ZK, sonst GK), Positionen und Sitzplätze je Fahrzeug als Liste), ungarische Methode je Stufe und die Kostenstufen samt Knappheit, Fixe bleiben, Sitzplätze beim zweiten Druck, direkt schreiben mit Rückgängig, Ablauf und Testlauf an einem vergangenen Alarm neben den Regeln, Rang der Personen als eigene Tabelle, Seite `/ausrueckeordnung` mit den Reitern Ausrückeordnung, Einteilungsregeln und Rang je Qualifikation (früher unter `/personal`), Ausrückeordnung je Alarmstufe und überörtlich (Regeln, genaueste gewinnt, Erkennung aus dem LSZ-Text, sonst Einsatzgebiet der Gruppe als Polygon oder Umkreis unter `/groups/<id>/standort`, umschaltbar, Fahrzeuge laut Ausrückeordnung per Knopf über der Fahrzeugspalte oder über „Vorschlag" ohne aktive Fahrzeuge, nie beim Öffnen der Seite) über dem Rang der Qualifikation (Matroid), ausgeblendete BlaulichtSMS-Empfänger wie Tablets (am Namen, markiert statt entfernt, Abgleich löscht übernommene Einträge), Takt der Zusagen (10 s in den ersten 10 Minuten, dann 30 s), Abgleich am Server für den Monitor und Zwischenspeicher der BlaulichtSMS-Abfragen je Gruppe |
| [docs/einsatz-drive-fotos.md](docs/einsatz-drive-fotos.md) | Einsatz-Fotos im Google Shared Drive |
| [docs/einsatz-backup.md](docs/einsatz-backup.md) | Einsatz sichern und zurückspielen: Umfang, was bewusst fehlt, Gruppenwahl beim Import, Dateinamen von Anhängen |
| [docs/einsatz-archiv.md](docs/einsatz-archiv.md) | Einsatz-Archiv: „nur lesen“ (Felder `readOnly*`, Durchsetzung in den Firestore-Regeln, Freigeben macht die Archivierung ungültig), Archivieren ins Drive am Server (Sicherung im Download-Format, unabhängige Zählung, PDF-Bericht mit Textprüfung statt Druckseite, MD5 und Zurücklesen), einziger PDF-Export auch der Druckseite (`/api/einsatz/<id>/bericht`, Querformat, Kostenersatz nur mit Recht), Kostenersatz-Belege als eigene PDFs, nur eine importierbare JSON-Datei, Drive-Picker über das Dienstkonto (einzeln geteilte Ordner per `in writers`), Löschen nur nach erneuter Prüfung, Reihenfolge Storage vor Firestore, Recht `gruppe.manage`, Archivordner je Gruppe, Laufzeitgrenzen |
| [docs/sybos-uebertrag.md](docs/sybos-uebertrag.md) | Seite „Sybos-Übertrag“: Aufbau in Sybos-Reihenfolge, wann Kopierfeld und wann alphabetische Tabelle, warum deutsch, Download von Anhängen und Drive-Fotos über den Server, CSV der Messreihen, Ableitung der Zeiten, Kräfte und Material, Gemini-Zusammenfassung als JSON-Schema mit zwei Feldern, Speichern am Einsatz |
| [docs/offline-modus.md](docs/offline-modus.md) | Offline-Modus: was offline geht und was nicht, Verbindungsstatus per Ping auf `/api/ping` statt `navigator.onLine` (nur 204 zählt, `NetworkOnly`-Regel, `onReconnect`), warum Dialoge nie auf die Bestätigung des Servers warten und neuer Client-Code die lokalen Schreibhelfer (`addDocLocal` & Co.) nimmt, warum sie nicht über `withFreshAuth` gehen, abgelehnte Schreibvorgänge in `syncErrors.ts` und ihre Anzeige am Status-Chip, Synchronisations-Symbol über `hasPendingWrites`, Server Actions einordnen (nachholen, Firestore lesen, nur online mit `OnlineOnly`), Warteschlange in IndexedDB für Server Actions und Uploads, Kaltstart ohne Netz (Zwischenspeicher der Anmeldung und warum er vertretbar ist, App-Shell, Android-Grenze), Firestore-Cache vorwärmen, Kartenkacheln für offline vorladen (nur basemap.at, eigener Cache, `ignoreVary`), leere Listen offline kennzeichnen (`fromCache`, `includeMetadataChanges`), Atemschutzwarnungen offline (Wecker, Wake Lock, native Benachrichtigung, Nachplanen), Grenzen (kein Abgleich zwischen Geräten offline, letzter Schreibvorgang gewinnt) |
| [docs/live-standort.md](docs/live-standort.md) | Live-Standort der Einsatzkräfte: warum ein Dokument je Gerät und nicht je Benutzer, Kopplung der Dokument-ID an die Firestore-Regeln, warum der Heartbeat nicht an der Geolocation hängt, die zwei Zeitgrenzen, Gerätelabel am Marker |
| [docs/strassen-routing.md](docs/strassen-routing.md) | Routing über Straße für Leitungen und Linien |
| [docs/loeschwasserfoerderung.md](docs/loeschwasserfoerderung.md) | Löschwasserförderung an der Leitung: Reibungstabelle und ihre Quelle, wahlweise Rohrhydraulik (Swamee-Jain) samt Stoffannahmen und Kupplungsverlust, warum die Tabelle die Kupplungen schon enthält, Querschnitt als Regler und die kanonische Form von `dimension`, Höhendaten, Pumpenstandorte, Länge und Schlaucheinteilung auf der Karte |
| [docs/einsatzmittel-staerke.md](docs/einsatzmittel-staerke.md) | Stärke der Einsatzmittel: die Schreibweise „1:8" und wer die `1` ist, was das Feld `besatzung` speichert und warum es tolerant gelesen wird, Rückfall auf die Besatzungszuordnung, Art des Einsatzmittels (`kategorie`) und warum Aufbau und Anhänger keine Führungskraft zählen und keine Personen aufnehmen, eigene gegen fremde Fahrzeuge in der Besatzung (Gruppierung nach Feuerwehr, zugeklappte Abschnitte), Fahrzeuge unter einer taktischen Einheit (`tacticalUnitId`, Stärke als Summe ohne Doppelzählung, Versetzen samt Fahrzeugen), Einheiten unter Einheiten als Baum (`unit-tree.ts`, Zyklen), Übersicht nach Einsatzort |
| [docs/pendelverkehr.md](docs/pendelverkehr.md) | Pendelverkehr an der Leitung und der Vergleich mit der Förderung: Umlaufformel, Füllstellen-Schranke, Fahrt-Routing, Planungswerte der Aufbauzeit, Seite „Löschwasserversorgung" |
| [docs/dammbau-sandsaecke.md](docs/dammbau-sandsaecke.md) | Sandsackbedarf für den Dammbau an der Linie: Verlege- und Befüllleistungstabellen der Lehrunterlage LU TE3 und ihre Gegenprüfung, Bauweisen, Freibord, Logistik, Summe über mehrere Dammabschnitte |
| [docs/einsatzort-ebenen.md](docs/einsatzort-ebenen.md) | Ebene je Einsatzort: Schalter `locationLayers` am Einsatz und warum standardmäßig aus, Ebene erst bei der ersten Zuordnung (`layer` am Einsatzort), Nachziehen beim Einschalten, Abziehen zurück auf „Einsatz“, warum Ausschalten keine Ebenen löscht, Einsatzort-Marker im Overlay seiner Ebene |
| [docs/koordinaten.md](docs/koordinaten.md) | Koordinaten lesen und schreiben: die Schreibweisen am Element, Zonenwahl bei UTM und BMN, warum der Rechtswert den Meridianstreifen verrät, Kartenlinks, was bewusst fehlt |
| [docs/karte-mehrfachauswahl.md](docs/karte-mehrfachauswahl.md) | Mehrfachauswahl auf der Karte: eigener Store statt Editor-Kontext, Registrierung der eingeblendeten Ebenen (`map.hasLayer`), was mitgeht (ein Punkt im Rahmen genügt; keine Zeichnungen und Wasserstände), Felder beim Verschieben samt Verlaufsstand und Audit-Log, Vorschau ohne Zurückspringen, Gesten (Umschalt + Ziehen, Auswahlmodus für Touch, Box-Zoom aus) |
| [docs/kartenlayer.md](docs/kartenlayer.md) | Kartenlayer in `tiles.ts`: Kachelgröße der WMS-Layer, GetCapabilities der Dienste, Layer-IDs Burgenland, WISA-Kachel-Cache (ohne Capabilities), Luftraum von Austro Control (Layerwahl, Bedingungen, 403 bei `Origin`, warum nicht die UAS-Geozonen) |
| [docs/verkehrsmeldungen.md](docs/verkehrsmeldungen.md) | Verkehrsmeldungen auf der Karte: eine Ebene, Quelle EVIS.AT für ganz Österreich (Region `AT`, `EVIS_REGIONS`), warum nicht mehr das ASFINAG-Content-Portal samt eigenem Autobahnnetz und was dabei fehlt, warum nicht je Bereich kleinere Pakete, warum nicht das Land Burgenland (nur Pressetext), Lizenzbedingungen (persönlicher Schlüssel nur am Server, nicht herabstufen, Lastgrenzen und Cache auch nach Fehlern, `TrafficRegulations` noch offen), gzip ohne Content-Encoding, Prüfsumme vor dem Abruf, Lesen nur bei geänderter Prüfsumme gegen Zeitfenster je Minute, Speicher (Blöcke vor dem Parsen entfernen, Situation für Situation, Texte als eigene Kopien), Route je Fahrtrichtung mit mitgeliefertem Verlauf, gestrichelte Gerade ohne Verlauf, UUIDs im Text, Secret erst mit Version mappen, Nachladen nur beim Verlassen des erweiterten Ausschnitts |
| [docs/hoehenmodell.md](docs/hoehenmodell.md) | Eigenes Höhenmodell: BEV-Datenquelle, Höhendatum und Kalibrierung, Kachelschema, Import und Höhenlinien |
| [docs/gelaende-3d.md](docs/gelaende-3d.md) | 3D-Ansicht des Geländes: Mesh in Mercator, lokal-metrische Szene, Überhöhung, Textur aus den Kartenkacheln |
| [docs/wasserstandsmodell.md](docs/wasserstandsmodell.md) | Wasserstandsmodell: Flutfüllung, Bänder am Element, Signatur, Kopplung an den Sandsackrechner |
| [docs/mcp-server.md](docs/mcp-server.md) | MCP-Server und OAuth 2.1: eigener Authorization Server, DCR und CIMD, Scopes, Tool-Set mit zwei Aufrufern, Bug-Report-Tools (Admin-Umfang, warum nicht hinter `MCP_WRITE_ENABLED`), Signaturschlüssel und Betrieb |
| [docs/lagekarte-austausch.md](docs/lagekarte-austausch.md) | Import und Export für lagekarte.info: beobachtetes Format, Kupplungsmarker, `ffnd`-Block, Symbolkatalog und seine Lücken |
| [docs/eigene-kartenebenen.md](docs/eigene-kartenebenen.md) | Eigene WMS-/WMTS-Kartenebenen je Einsatz: Abgrenzung „Kartenebene" gegen „Ebene", Berechtigungen und warum die Firestore-Regeln nichts prüfen, GetCapabilities über den Server, Darstellung im Layer-Control |
| [docs/atemschutz-ablauf.md](docs/atemschutz-ablauf.md) | Wer macht was — mit und ohne Atemschutzsammelplatz: Zuteilung gegen Einsatzauftrag, wo die Uhr startet, was ins Einsatztagebuch geht |
| [docs/atemschutzsammelplatz.md](docs/atemschutzsammelplatz.md) | Atemschutzsammelplatz: warum jede Bereitstellung eines Trupps eine eigene Zeile ist, die sechs Kennungen der Flaschensuche und warum die Barcode-Spalte des Sybos-Exports nicht allein trägt, Dublettenbehandlung im Import, Berechtigungen, Kamera in der Android-App, Mangel-Verallgemeinerung, warum das Füllprotokoll unter der Gruppe liegt, Füllstation als Gerätetyp, Vorbelegung von `verrechnen` und `zweck`, wer eine Füllung nachträglich ändern darf, Ausdruck/CSV-Export/CSV-Import des Füllprotokolls, Verrechnung der Füllungen: Tarifwahl, Berechtigung, Storno, Zuteilung an eine taktische Einheit |
| [docs/atemschutzueberwachung.md](docs/atemschutzueberwachung.md) | Atemschutzüberwachung (Einsatzzeitkontrolle): warum eine eigene Seite und nicht ein Reiter des Sammelplatzes, warum dieselbe Trupp-Sammlung, Druckabfragen als Array, rechnerische Einsatzdauer und ihre Gegenprüfung an FH-06, Rückmarschdruck = doppelter Vormarschdruckabfall, Drittelmarken gegen gemessenen Verbrauch, Gerätesatz aus dem Bestand, Geräte am Trupp, Warnungen auf zwei Wegen (Cloud Scheduler und FCM plus die offene Seite), Nutzlast im Service Worker, erneuter Einsatz und Übergabe zurück an den Sammelplatz, was „Trupp übernehmen" tut, taktische Einheit am Trupp (`entsendetAn`), die Kategorien ASSP und „nicht zugeordnet", Reiter je Einheit und „meine Einheit" als Geräteangabe, angetretener Rückzug beendet die Warnungen, Pause mit abgeschlossenem Lungenautomaten (`pause` an der Druckabfrage, pausierte Zeit ist keine Atemzeit, Warnungen ruhen, Widget ohne Countdown) und Statusknöpfe auf der Karte, Druckverlauf als Kurve, Sekunden in den Zeitfeldern, Push-Erlaubnis am Gerät, Mindestmessfenster des gemessenen Verbrauchs, Vorlauf der Meldung gegen Farbschwelle der Karte, überholte Drittelmarken, Warnungen als Snackbar auf der Seite, Einsatzauftrag als eigener Dialog, Einsatztagebuch-Einträge und ihr Merker, Überwachung ohne Übernahme, Steuerung per Sprach-Assistent: Trupp-Zuordnung aus dem Gesagten und Rückfrage nur bei auffälligen Werten |
| [docs/gruppen-stammdaten.md](docs/gruppen-stammdaten.md) | Absender, Bankverbindung und Logo je Gruppe: warum sie gemeinsam liegen, warum ohne sie kein Beleg entsteht, warum das Logo kein SVG sein darf, Storage-Pfad und Signierung |
| [docs/logo-und-icons.md](docs/logo-und-icons.md) | Logo und App-Icons: Entwürfe in `docs/design/` und `npm run icons`, warum JPEG statt nachgezeichnetem SVG, Freistellen mit weichen Kanten, Favicon auf weißer Kachel, Android blau gegen Web weiß, DEV-Icons, warum das Rot des Logos nicht `secondary` ist |
| [docs/geraete-lager.md](docs/geraete-lager.md) | Geräte & Material: Sybos-Export mit einer Zeile je Artikel und Lagerort, `lagerortKey` als Import-Identität, warum `verbrauchsmaterial` ein Flag ist und nicht der Material-Typ, Geräte zuordnen gegen Material verbrauchen, warum `bestandGesamt` mitgeführt wird und der Mindestbestand je Artikel gilt, Verbrauch per Abgleich (`reconcileVerbrauch`) über die Offline-Warteschlange und warum das idempotent ist, Nachbestellmail nur beim Unterschreiten an die Mängel-E-Mail, Pflege durch Gruppen-Admin und Gerätemeister, warum Atemschutz getrennt bleibt, warum der Import gebuchten Bestand nie still überschreibt, Sets: warum eine eigene Sammlung und Einzeleinträge mit `setZuordnungId`, der Set-Artikel als eigener Eintrag, Code-Regel „Set gewinnt“, fester Lagerort mit Rückfall, Chargen: Aufteilung im Lagerort statt eigener Bestandszeile, FEFO im Client, „Charge prüfen“, Kürzen beim Senken, Ablaufmail, Historie je Artikel (Protokollarten in `geraetBuchung`, Werte als Text, Zuordnungen über die Warteschlange) |
| [docs/bekleidung.md](docs/bekleidung.md) | Bekleidungsverwaltung: einzeln gegen Menge je Artikeltyp, Eigentum privat, Waschzähler mit Altbestand und Programm, Rolle Bekleidungswart und warum die Firestore-Regel das Benutzerdokument liest, Schreiben nur per Server Action in Transaktionen, Chargen bei Mengenartikeln als eigene Bestandsdokumente (und warum nicht wie bei den Geräten), einmaliger Excel-Import und die Eigenheiten der Datei, Artikeltypen zusammenführen (in der Vorschau und danach, Hersteller als Charge), von einzeln auf Menge umstellen und was dabei verloren geht, aufklappbare Listen in Lagerstand und Stücke, Lager statt Person im Import, Weitergeben an eine andere Person ohne Lagerbuchung, Bemerkungen an Artikel, Stück und Ausgabe |
| [docs/personal.md](docs/personal.md) | Personalstand je Gruppe (`groups/{groupId}/person`) und die Seite `/personal`: warum eine Liste für Fahrtenbuch, Bekleidung und Atemschutz, Qualifikationen `kraftfahrer` (fehlt → ja) und `atemschutztraeger` (fehlt → nein) und wo sie filtern, wer pflegt, warum nicht unter `/admin`, Benutzerkonten und BlaulichtSMS-ID am Personaleintrag |
| [docs/rettungskarten.md](docs/rettungskarten.md) | Rettungskarten aus dem Euro-Rescue-Katalog: warum kein Deep Link in die App geht, die offene API von Euro NCAP, Cache, Zuordnung Zulassung → Variante |
| [docs/objektplaene.md](docs/objektplaene.md) | Unterlagen zu Risikoobjekten und gefährdeten Objekten (beide Arten gemeinsam, Art als Pfad, eine Regel für beide), Ablage unter dem Objekt statt im Cluster, Freigabe an Gruppen (`groups` am Objekt, Metadatum `groups` an der Datei statt `firestore.get`, Recht `risikoobjekte.manage`, Objekte anlegen durch Gruppen-Admins, GIS-Objekte nur verknüpfen), Indizieren im Browser beim Hochladen, Erkennung der Melderkennung `Gruppe/Melder` und ihre Ausschlüsse, normierte Boxen über das Viewport von pdfjs, Seitentext für die Volltextsuche und seine Grenze, Suche nach Melder oder Text, Viewer (Canvas-Grenze, Zwei-Finger-Zoom), Offline-Zwischenspeicher je SHA-256, Abgleich mit dem Drive-Link am Objekt (beim Öffnen, md5 bzw. Version, Google-Dokumente als PDF-Export, feste Dokument-ID, pdfjs-Worker unter Node, Service Account im Shared Drive), Texterkennung gescannter Pläne mit Cloud Vision (asynchron über den Bucket, EU-Endpunkt, Melder über Zeichenboxen, `ocr` als einmaliger Versuch), Neu einlesen je Plan und für alle unter Admin Actions, alle Drive-Ordner auf einmal abgleichen, erneutes Enter springt wieder zum Treffer, was fehlt |

## Commands

```bash
npm run dev          # Development server (Turbopack)
npm run build        # Production build (Turbopack)
npm run start        # Start production server
npm run lint         # ESLint validation
npm run typecheck    # TypeScript type check (TypeScript 7)
npm run test         # Run Vitest tests once
npm run test:watch   # Run Vitest in watch mode
npm run test:coverage # Run Vitest with coverage report (coverage/)
npm run check        # Run all checks: typecheck, lint, tests, build
npm run clean:cache  # Turbopack-Caches löschen, s. docs/build-und-toolchain.md
npm run tfvars:dev   # Deploy-Variablen für terraform aus dem laufenden Dienst holen
npm run tfvars:prod  # dito für prod (siehe „Deployment")
NO_COLOR=1 npm run test  # Run tests without ANSI colors (easier to parse output)
```

**After completing a feature or bugfix, run the checks individually (not `npm run check`) so the source of any error is easier to spot:**

```bash
npm run typecheck      # TypeScript type check
npx eslint             # Lint
npx vitest run         # Tests
npx next build         # Production build
```

Run them in order and fix errors before moving on to the next step. Only run `npm run check` when you want a single combined pass.

**WICHTIG: TypeScript-Fehler dürfen NIEMALS ignoriert werden.** Auch wenn ein Fehler scheinbar vorbestehend ist, muss er untersucht und behoben werden, bevor committed wird. Kein Commit mit TSC-Fehlern.

Der Typecheck läuft über **TypeScript 7**, das Paket `typescript` bleibt bewusst bei 6.x;
der Turbopack-Cache wird nie kompaktiert und wächst mit jedem Build; der Android-Build
braucht **JDK 21**. Begründung und Details:
[docs/build-und-toolchain.md](docs/build-und-toolchain.md).

Data import scripts (require `GOOGLE_APPLICATION_CREDENTIALS` env var):

```bash
npm run extract <har-file> <prefix>   # Parse HAR files from Burgenland GIS
npm run import <type> <csv-file>      # Import CSV to Firestore
npm run clusterHydrants               # Generate geohashed clusters
npm run updateClusters                # Update cluster data in Firestore
npm run terrainCalibrate              # Versatzgitter EVRF2000 → müA, s. docs/hoehenmodell.md
npm run terrainImport                 # Terrainkacheln aus dem BEV-ALS-DGM bauen und hochladen
```

## Git Worktrees

Use `.worktrees/` directory for git worktrees (project-local, hidden).

Set up a worktree with the script, not with a bare `git worktree add`:

```bash
npm run worktree -- <branch>              # e.g. fix/123-kurzbeschreibung
npm run worktree -- <branch> --base main  # other base (default: origin/main)
npm run worktree -- <branch> --no-install # skip npm install
```

[scripts/setupWorktree.mjs](scripts/setupWorktree.mjs) creates `.worktrees/<branch with - instead of />`
(an existing local or remote branch is checked out as is), copies the gitignored local files
from the main checkout — `.env.local`, `.env`, `.envrc` (plus `direnv allow`), `.firebaserc`,
`certificates/` for `npm run dev:https`, the service account files under `config/` and
`capacitor/android/local.properties` — and runs `npm install --ignore-scripts`. Run on an
existing worktree folder, it only copies the files that are still missing. New local files
that every worktree needs go into `LOCAL_FILES` in the script.

## Git Workflow

`next-env.d.ts` is gitignored — Next.js regenerates it on every `dev`/`build` and there's no need to stage or reset it.

**Wichtig:** `gh push` existiert nicht. Zum Pushen immer `git push` verwenden.

### Arbeiten an GitHub-Issues

Wird die Arbeit an einem Issue beauftragt (z.B. „arbeite an #123", „fix #123"), gilt
standardmäßig der Ablauf aus dem Skill `github-issue-workflow` — Issue übernehmen,
Worktree anlegen, implementieren, Checks, PR, Worktree entfernen — ohne Rückfrage, es sei
denn, es wird ausdrücklich etwas anderes verlangt.

### Plan- und Spec-Dokumente (Superpowers)

Alle Markdown-Dateien unter `docs/superpowers/` sind **gitignored**
(`.gitignore`: `/docs/superpowers/**/*.md`) und werden **nicht committet**. Das betrifft insbesondere:

- `docs/superpowers/plans/` — Implementierungspläne (Superpowers `writing-plans` / `executing-plans`)
- `docs/superpowers/specs/` — Design-/Spec-Dokumente (Superpowers `brainstorming`)

Neue Pläne und Specs gehören daher immer in `docs/superpowers/plans/` bzw. `docs/superpowers/specs/` —
sie bleiben rein lokale Arbeitsdokumente. Sie dürfen nicht gestaged oder mit `git add -f` erzwungen werden
und sind auch kein Teil von PR-Änderungslisten.

Das ältere Verzeichnis `docs/plans/` ist weiterhin versioniert (historische Pläne/Designs).
Dort keine neuen Dokumente ablegen.

### Conventional Commits

Alle Commit-Messages müssen dem [Conventional Commits](https://www.conventionalcommits.org/) Format folgen:

```text
<type>[optional scope]: <description>
```

Typen:

- `feat:` — Neues Feature (→ Minor Release)
- `fix:` — Bugfix (→ Patch Release)
- `chore:` — Wartung, Dependencies, CI (kein Release)
- `docs:` — Dokumentation
- `refactor:` — Refactoring ohne Funktionsänderung
- `test:` — Tests hinzufügen/ändern
- `perf:` — Performance-Verbesserung
- `ci:` — CI/CD Änderungen

Breaking Changes werden mit `!` nach dem Typ oder mit `BREAKING CHANGE:` im Body markiert (→ Major Release):

```text
feat!: neues Auth-System ersetzt bisheriges Login
```

### Pull Requests

PR-Titel im Conventional-Commit-Format, Beschreibung auf Deutsch, Label nach Commit-Typ,
Assignee `r00tat`, `Closes #<issue>` im Body. Vorlage und Details:
Skill `github-issue-workflow`.

### Releases

Semantic Versioning, Tag-Format `v<major>.<minor>.<patch>`, Beschreibung auf Deutsch nach
den Kategorien aus `.github/release.yml`. Ablauf und Vorlage:
[docs/releases.md](docs/releases.md).

## Deployment

Ausgerollt wird mit `tofu apply` über [terraform/](terraform/), **nicht** mit
`gcloud run deploy`; ein `gcloud run services update-traffic` von Hand ist kein Rollback,
sondern Drift. Ein Push auf main deployt dev, ein Release-Tag deployt prod — aus PRs wird
nicht deployt. Rollout eines Branches, Rollback, Traffic-Tags, Revisions-Fingerabdruck und
Projekt-Basis: [docs/deployment.md](docs/deployment.md).

## Testing (TDD)

**For all new features, write tests first before writing implementation code.** Follow test-driven development:

1. Write failing tests that define the expected behavior
2. Run `npm run test` to confirm the tests fail
3. Implement the feature code to make the tests pass
4. Run `npm run test` again to confirm all tests pass

Tests use **Vitest** with `@testing-library/react` and `@testing-library/jest-dom`. Place test files **directly next to** the source file they test using the `*.test.ts` / `*.test.tsx` naming convention (e.g., `utils.ts` → `utils.test.ts` in the same directory). Do **not** use `__tests__/` folders.

## Sprache im Code

**Bezeichner sind englisch:** Funktionen, Variablen, Konstanten, Parameter,
Typen, Interfaces, Komponenten, Hooks und Dateinamen neuer Module.
**Kommentare, Doku, Testbeschreibungen und Werte dürfen deutsch sein** —
UI-Texte, Fachbegriffe als Daten, Log-Meldungen.

```ts
// Richtig:
export function findSimilar(devices: AtemschutzGeraet[], raw: string) { … }
const SCAN_CONFIRMATIONS = 3;

// Falsch:
export function findAehnlich(geraete: AtemschutzGeraet[], raw: string) { … }
const SCAN_BESTAETIGUNGEN = 3;
```

Ausnahmen:

- **Persistierte Feldnamen** in Firestore (`inventarNr`, `flaschenNummer`,
  `atemschutzTrupp`) und Message-Schlüssel bleiben, wie sie sind. Sie umzubenennen
  ist eine Datenmigration, keine Stilfrage.
- **Bestehender Code mit deutschen Namen** wird nicht nebenbei umbenannt. Wer
  darin arbeitet, benennt neue Bezeichner englisch; ein Umbenennen des
  Bestands gehört in einen eigenen `refactor:`-Commit.
- Ein Fachbegriff ohne gute englische Entsprechung darf als Wortteil stehen,
  wenn er im Datenmodell schon so heißt (`truppKey`, `geraetId`).

## Tech Stack

- **Next.js 16** with App Router (not Pages Router)
- **React 19** + **TypeScript**
- **Material-UI (MUI)** for components
- **Leaflet** + **React Leaflet** for maps
- **Firebase**: Firestore (database), Storage (files), Auth, Cloud Messaging
- **NextAuth.js** for session management
- **Serwist** for PWA/service worker

## MUI Guidelines

**Tooltip + disabled Button:** MUI Tooltip benötigt Events vom Child-Element. Ein `disabled` Button/IconButton/Fab feuert keine Events. Daher muss ein `<span>` Wrapper um das disabled Element gelegt werden:

```tsx
// Richtig:
<Tooltip title="Hilfe">
  <span>
    <IconButton disabled={isLoading}>
      <HelpIcon />
    </IconButton>
  </span>
</Tooltip>

// Falsch (verursacht MUI-Warnung):
<Tooltip title="Hilfe">
  <IconButton disabled={isLoading}>
    <HelpIcon />
  </IconButton>
</Tooltip>
```

Dies gilt für alle Button-Varianten (`Button`, `IconButton`, `Fab`) innerhalb von `Tooltip`.

**Chip (und jedes `div`) in Typography:** `Typography` rendert je Variante ein
Blockelement — `body1`/`body2` ein `<p>`. Ein `Chip` darin ist ein `<div>` in
einem `<p>`, also ungültiges HTML, und React warnt zur Laufzeit mit
„cannot be a descendant of". Deshalb `component="div"` setzen:

```tsx
// Richtig:
<Typography variant="body2" component="div">
  1,5 bar je 100 m
  <Chip size="small" label="abgeleitet" />
</Typography>

// Falsch (Hydration-Warnung):
<Typography variant="body2">
  1,5 bar je 100 m
  <Chip size="small" label="abgeleitet" />
</Typography>
```

## Architecture

### Directory Structure

- `src/app/` - Next.js App Router pages and API routes
- `src/components/` - React components organized by feature (Map/, firebase/, providers/, pages/, FirecallItems/, Kostenersatz/)
- `src/hooks/` - Custom React hooks (34 hooks for Firebase, map editing, positioning, etc.)
- `src/common/` - Shared utilities and type definitions
- `src/server/` - Server-side utilities (Firebase admin, data import/export)
- `src/worker/` - Service worker with FCM integration
- `firebase/` - Firestore rules and indexes (separate dev/prod environments)

### Server Actions vs API Routes

Prefer Next.js Server Actions (`'use server'`) over API route handlers (`src/app/api/`) for data mutations and server-side operations. Server Actions provide better type safety, simpler client integration, and reduce boilerplate compared to manually creating API endpoints.

**All server actions must be protected** with the appropriate auth guard from `src/app/auth.ts`:

- `actionAdminRequired()` — admin-only operations (user management, system config)
- `actionPermissionRequired(groupId, perm)` — a permission within *one* group, e.g. `'gruppe.manage'` (group settings), `'fahrtenbuch.manage'`, `'geraete.manage'`, `'personal.manage'`, `'bekleidung.read'`/`'bekleidung.manage'`, `'kostenersatz.use'`. Always check the permission of the task, never a role. Catalog in `src/common/permissions.ts`; see [docs/berechtigungen.md](docs/berechtigungen.md)
- `actionGroupMemberRequired(groupId)` — any member of the group (or global admin)
- `actionUserRequired()` — any authorized/logged-in user
- `actionUserAuthorizedForFirecall(firecallId)` — user authorized for a specific firecall (member or guest)
- `actionFirecallPermissionRequired(firecallId, perm)` — a permission in the *firecall's* group (e.g. Kostenersatz at an operation); guests never pass

In client components use `useCan(groupId, perm)` / `useCanAny(perm)` from `src/hooks/usePermissions.ts`. Roles and their derived fields on the user document are written **only** through `writeUserRoles()` (`src/server/auth/userRoles.ts`).

Call the guard at the top of every server action before any logic. For API routes (legacy), use `adminRequired(req)` from `src/server/auth/adminRequired.ts` instead.

### Key Patterns

**Context Providers** (in `src/components/providers/`): FirecallProvider, FirecallLayerProvider, MapEditorProvider wrap the app for global state.

**Firebase Integration**:

- Client-side Firebase in `src/components/firebase/firebase.ts`
- Server-side Admin SDK in `src/server/firebase/admin.ts`
- Separate dev (`ffndev`) and prod Firebase projects configured via `NEXT_PUBLIC_FIRESTORE_DB`

**Authentication Flow**: Firebase Auth (client) → Firebase ID token → NextAuth Credentials provider (server verification) → Session with authorization flags (`isAuthorized`, `isAdmin`, `groupRoles`, and `groups` derived from it).

**Map Architecture**: `PositionedMap` → `Map` (Leaflet config) → `Clusters` (marker clustering) + layer components in `components/Map/layers/`.

**Service Worker / PWA** (`@serwist/turbopack`): gebaut aus `src/worker/index.ts`, ausgeliefert
über einen Route Handler unter `/serwist/sw.js`. Wer dort eine `process.env.*`-Variable liest,
trägt sie in `SERVICE_WORKER_ENV_KEYS` ([serviceWorkerDefine.ts](src/server/serviceWorkerDefine.ts))
ein — sonst scheitert die Registrierung vollständig. Details:
[docs/service-worker-pwa.md](docs/service-worker-pwa.md).

### Firestore Collections

- `call` - Emergency calls/operations (Einsätze); `readOnly` sperrt den Einsatz in den Firestore-Regeln, `archive` ist der Vermerk der Drive-Archivierung, beide nur per Server Action (siehe [docs/einsatz-archiv.md](docs/einsatz-archiv.md))
- `item` - Items within firecalls (hydrants, vehicles, personnel)
- `livelocation` - Live-Standorte je Einsatz (`call/{einsatzId}/livelocation/{uid}_{deviceId}`), **ein Dokument je Gerät** (siehe [docs/live-standort.md](docs/live-standort.md))
- `history` - Event history entries
- `layer` - Element-Gruppierung je Einsatz (**nicht** Kartenebenen)
- `mapLayer` - Eigene WMS-/WMTS-Kartenebenen je Einsatz (siehe [docs/eigene-kartenebenen.md](docs/eigene-kartenebenen.md))
- `user` - User profiles with authorization; Gruppenrollen in `groupRoles` (Quelle) plus abgeleitet `groupPerms`/`permsAny` für die Firestore-Regeln, geschrieben nur über `writeUserRoles()`; Heimatgruppe `homeGroup` als Vorauswahl der Gruppenseiten und neuer Einsätze, keine Berechtigung, geschrieben nur über `writeHomeGroup()` (siehe [docs/berechtigungen.md](docs/berechtigungen.md))
- `userSettings` - UI-Einstellungen je Benutzer (`userSettings/{uid}`): Sprache `language` (per Server Action) und Menü-Favoriten `menuFavorites` (geordnete Liste fester Menüpunkt-IDs aus `src/components/site/drawerItems.tsx`, im Browser geschrieben). Lesen und schreiben nur der Benutzer selbst und Admins
- `widgetDevice` - Registrierung je App-Installation für die Daten-Widgets der Android-App (`widgetDevice/{installationId}`): `uid`, FCM-`token`, gewählter Einsatz `firecallId` (Atemschutz), Gruppen `groups` aus der Sitzung (Zusagen), Widget-Typen `widgets`. Nur der Server liest und schreibt; angemeldet über `registerWidgetDevice` (siehe [docs/startbildschirm.md](docs/startbildschirm.md))
- `person` - Personalstand je Gruppe (`groups/{groupId}/person`): Name, Kontakt, BlaulichtSMS-ID, Benutzerkonten (`userIds`), Qualifikationen `kraftfahrer`/`atemschutztraeger`, Reservestand `reserve` (nicht in den Auswahllisten von Einsatz, Fahrtenbuch, Atemschutz und Füllprotokoll, aber weiter Mitglied), Rang je BlaulichtSMS-Qualifikation `qualifikationRang` und Kürzel nur in der Einsatzkarte `zusatzQualifikationen` (etwa TEC, zählen in der Einteilung wie BlaulichtSMS-Qualifikationen; siehe [docs/einteilung-vorschlag.md](docs/einteilung-vorschlag.md)). Eine Liste für Fahrtenbuch, Bekleidung und Atemschutz, gepflegt auf `/personal` (siehe [docs/personal.md](docs/personal.md))
- `blaulichtSmsIncident` - Sperrdokument je Einsatz aus BlaulichtSMS-Alarmen (`{groupId}_{Hauptalarm}` → `firecallId`), damit zwei gleichzeitige Aufrufe von `POST /api/einsatz` keinen zweiten Einsatz anlegen; nur der Server schreibt (siehe [docs/blaulicht-sms.md](docs/blaulicht-sms.md))
- `clusters6` - Geohashed hydrant clusters
- `risikoobjekt/{id}/dokument`, `gefahrobjekt/{id}/dokument` - Unterlagen zu einem Risikoobjekt bzw. gefährdeten Objekt (Datei in Storage unter `{art}/{id}/`) mit Seitentext und Melderindex; lesen nur Mitglieder der Gruppen in `groups` am Objekt (und Admins), anlegen mit `risikoobjekte.manage` in einer dieser Gruppen, sonst Server Actions (siehe [docs/objektplaene.md](docs/objektplaene.md))
- `bugReport` - In-App Bug-Reports & Feature-Requests (siehe unten)
- `appConfig` - App-weite Konfiguration (u.a. Dokument `bugReport` mit Empfänger-E-Mails, `permissionsMigration` mit dem Stand der Rollen-Migration)
- `atemschutzGeraet` - Atemschutz-Ausrüstung je Gruppe (`groups/{groupId}/atemschutzGeraet`, siehe [docs/atemschutzsammelplatz.md](docs/atemschutzsammelplatz.md))
- `atemschutzFuellung` - Füllprotokoll je Gruppe (`groups/{groupId}/atemschutzFuellung`), mit `firecallId` als Einsatzbezug und `zweck` als Anlass. Ändern/Löschen nur durch den Erfasser (Firestore-Regel) bzw. den Gruppen-Admin (Server Action), nie nach der Verrechnung
- `atemschutzRechnung`, `atemschutzEmpfaenger`, `atemschutzConfig` - Verrechnung der Flaschenfüllungen je Gruppe, lesen nur mit `kostenersatz.use` in der Gruppe; **ohne** Absender und Bankverbindung, die liegen in `groupConfig` (siehe [docs/atemschutzsammelplatz.md](docs/atemschutzsammelplatz.md))
- `groupConfig` - Stammdaten einer Gruppe: Absender, Bankverbindung und Logo (`groups/{groupId}/groupConfig/stammdaten`). Von Kostenersatz **und** Atemschutz-Verrechnung gelesen (siehe [docs/gruppen-stammdaten.md](docs/gruppen-stammdaten.md)); außerdem die Funktionen der Besatzung samt Kürzel und Farben (`groups/{groupId}/groupConfig/crewFunktionen`, siehe [docs/monitor-einbindung.md](docs/monitor-einbindung.md), „Funktionen der Besatzung“) und die Einteilungsregeln für den Einteilungsvorschlag (`groups/{groupId}/groupConfig/einteilung`, schreiben nur Server Action mit `personal.manage`, siehe [docs/einteilung-vorschlag.md](docs/einteilung-vorschlag.md))
- `kostenersatzConfig` - Mailvorlagen des Kostenersatzes je Gruppe (`groups/{groupId}/kostenersatzConfig/email`), lesen nur mit `kostenersatz.use` in der Gruppe. Die Berechnungen am Einsatz (`call/{id}/kostenersatz`) verlangen `kostenersatz.use` in der Gruppe des Einsatzes, Gäste nie (siehe [docs/berechtigungen.md](docs/berechtigungen.md))
- `atemschutzTrupp` - Bereitstellungen der Atemschutztrupps je Einsatz (`call/{firecallId}/atemschutzTrupp`). Trägt **beides**: die Logistik des Sammelplatzes und die Felder der Atemschutzüberwachung (`abfragen`, `ueberwachungUids`, `ueberwachungSeit`/`ueberwachungBis` als Zeitraum der Zeitkontrolle, `warnungen`, Gerätesatz) — ein Trupp ist ein Trupp (siehe [docs/atemschutzueberwachung.md](docs/atemschutzueberwachung.md))
- `atemschutzAusgabe` - Ausgabe der Ausrüstung am Sammelplatz je Einsatz
- `geraet` - Geräte und Lagerartikel je Gruppe (`groups/{groupId}/geraet`, ID = Sybos-`ID`), mit Flag `verbrauchsmaterial`, `mindestbestand` und mitgeführtem `bestandGesamt`. Atemschutz liegt **nicht** hier (siehe [docs/geraete-lager.md](docs/geraete-lager.md))
- `geraetBestand` - Bestand je Artikel und Lagerort (`groups/{groupId}/geraetBestand`, Import-Identität über `lagerortKey`), mit Chargen-Aufteilung `chargen`
- `geraetBuchung` - Protokoll jeder Mengenänderung **und** jeder Änderung an Stammdaten, Chargen, Lagerorten, Sets und Geräte-Zuordnungen je Gruppe (`groups/{groupId}/geraetBuchung`, Historie, siehe [docs/geraete-lager.md](docs/geraete-lager.md)). `geraet`, `geraetBestand` und `geraetBuchung` schreiben nur Server Actions
- `geraetSet` - Sets für Geräte und Material je Gruppe (`groups/{groupId}/geraetSet`): Name, Codes, Inhalte, optional an einen Sybos-Set-Artikel gebunden. Schreiben nur Server Actions; im Einsatz entstehen daraus Einzeleinträge in `geraetEinsatz` mit `setZuordnungId` (siehe [docs/geraete-lager.md](docs/geraete-lager.md), Abschnitt „Sets")
- `geraetEinsatz` - Zuordnung und Verbrauch von Geräten/Material im Einsatz (`call/{firecallId}/geraetEinsatz`), lokal geschrieben; das Abbuchen gleicht `syncGeraetVerbrauch` nach
- `bekleidungArtikel`, `bekleidungStueck`, `bekleidungBestand`, `bekleidungAusgabe`, `bekleidungWaesche` - Bekleidungsverwaltung je Gruppe (`groups/{groupId}/…`): Artikeltypen, Einzelstücke, Mengenbestand je Größe und Charge, Ausgabe-Verlauf, Waschgänge. Lesen nur mit dem Recht `bekleidung.read` in der Gruppe (Bekleidungswart, Gruppen-Admin) oder als Admin; schreiben nur Server Actions (siehe [docs/bekleidung.md](docs/bekleidung.md))
- `monitorLink` - Monitor-Links für das BlaulichtSMS-Dashboard (`monitorLink/{token}`), Token = Dokument-ID; nur Server Actions lesen und schreiben (siehe [docs/monitor-einbindung.md](docs/monitor-einbindung.md))
- `firecallArchive`, `firecallArchiveConfig` - Archivvermerk je Einsatz (bleibt nach dem Löschen) und Archivordner je Gruppe; nur Server Actions (siehe [docs/einsatz-archiv.md](docs/einsatz-archiv.md))
- `oauthClients`, `oauthAuthCodes`, `oauthRefreshTokens`, `oauthConsents` - OAuth-Authorization-Server des MCP-Zugangs, rein serverseitig (siehe [docs/mcp-server.md](docs/mcp-server.md))

## Bug Reports / Feedback

In-App-Bug-Reports und Feature-Requests landen in der Firestore-Collection `bugReport`
([src/components/bugReport/](src/components/bugReport/)), verwaltet unter `/admin/bug-reports`.
**Produktive Reports liegen in der Default-Datenbank `(default)` des Prod-Projekts**, nicht in
`ffndev`. Der Melder sieht seine Reports unter `/meine-meldungen` (nur Status, Lösung
`resolution` und Kommentare mit `visibility: 'reporter'`). Firestore-Zugriff nur über
`src/server/bugReport/bugReportService.ts`. Abfrage über den Firebase MCP oder den eigenen
MCP-Server (Scopes `bugreport:read`/`bugreport:write`), Bearbeitung, Verlauf und
Screenshot-Aufnahme: [docs/bug-reports.md](docs/bug-reports.md).

## German Terminology

Key domain terms used throughout the codebase:

- **Einsatz/Firecall** - Emergency operation
- **Einsatztagebuch** - Operational diary
- **Geschäftsbuch** - Business logbook
- **Fahrzeuge** - Vehicles
- **Schadstoff** - Hazardous materials
- **Lageführung** - Situation management
- **Hydranten** - Fire hydrants
- **Kostenersatz** - Cost recovery (billing for fire department services per tariff ordinance)
- **Atemschutzsammelplatz (ASSP)** - Breathing apparatus staging area
- **Füllprotokoll** - Cylinder filling log
- **Atemschutztrupp** - Breathing apparatus team (usually three)

## Environment Configuration

Required environment variables (see `.env.local`):

- Firebase config (`NEXT_PUBLIC_FIREBASE_*`)
- `NEXT_PUBLIC_FIRESTORE_DB` - `ffndev` for dev, empty/default for prod
- `NEXTAUTH_SECRET`, `NEXTAUTH_URL`
- `PASSKEY_ALLOWED_ORIGINS` (optional) — komma-separierte Allowlist erlaubter
  Origins; ohne sie gilt `NEXTAUTH_URL` plus localhost. Siehe
  [docs/auth-und-origins.md](docs/auth-und-origins.md).
- `CRON_INVOKER_EMAILS` — Allowlist der Service-Account-Adressen, die
  zeitplan-gesteuerte Endpoints aufrufen dürfen (auch die Aufrufe aus Cloud
  Tasks). **Pflicht:** ohne die Variable lehnt `cronRequired` jeden Aufruf ab
  (fail closed). Siehe [docs/auth-und-origins.md](docs/auth-und-origins.md).
- `ATEMSCHUTZ_TASKS_QUEUE`, `ATEMSCHUTZ_TASKS_INVOKER` (optional) — Queue-Pfad
  und OIDC-Konto für die Termine der Atemschutzwarnungen. Ohne sie wird nichts
  geplant und es bleibt beim Netz-Zeitplan; lokal der Normalfall. Siehe
  [docs/atemschutzueberwachung.md](docs/atemschutzueberwachung.md).
- `CRON_OIDC_AUDIENCE` (optional) — erwartete Audience des OIDC-Tokens. Ohne
  Angabe gilt `getBaseUrl()`. Nötig, wenn Cloud Scheduler auf die
  `run.app`-URL zeigt, die App aber unter der Custom Domain läuft.
- `MCP_OAUTH_SIGNING_KEY` — RSA-Privatschlüssel (PKCS#8 PEM) des
  OAuth-Authorization-Servers. In der Cloud aus dem Secret Manager, lokal als
  Umgebungsvariable. Siehe [docs/mcp-server.md](docs/mcp-server.md).
- `MCP_WRITE_ENABLED` — schaltet die schreibenden MCP-Tools für Einsatzdaten frei. In
  dev und prod an; `"false"` dient als Notaus. Die Bug-Report-Tools (nur Admins) hängen nicht daran.
- `GEMINI_LIVE_API_KEY` (optional) — API-Key der Gemini Developer API, aus dem
  die Server Action die kurzlebigen Tokens der Live-Sitzung prägt. **Nicht** der
  öffentliche Browser-Key, sondern ein eigener, ausschließlich auf
  `generativelanguage.googleapis.com` eingeschränkter Key, den Terraform
  anlegt und selbst in den Secret Manager schreibt. Ohne ihn fällt der
  Sprach-Assistent auf den Einzelaufruf zurück — lokal der Normalfall. Siehe
  [docs/ai-sprachassistent.md](docs/ai-sprachassistent.md) und
  [docs/api-keys.md](docs/api-keys.md).
- `NEXT_PUBLIC_FIREBASE_AUTH_PROXY` (optional) — `true` lässt den
  Firebase-Auth-Handler unter der eigenen Domain laufen statt auf
  `firebaseapp.com`; nötig für den Google-Login in WebKit-Browsern. Je Gerät
  mit `?authProxy=1` umschaltbar. **Jede Origin braucht dafür einen
  Redirect-URI-Eintrag am OAuth-Client.** Siehe
  [docs/auth-und-origins.md](docs/auth-und-origins.md).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
