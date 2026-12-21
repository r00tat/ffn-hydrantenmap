# Einsatz-Archiv: nur lesen, ins Drive archivieren, löschen

Firestore und Cloud Storage wachsen mit jedem Einsatz, vor allem durch Verlauf
(`history`), Audit-Log und Anhänge. Abgeschlossene Einsätze lassen sich deshalb
in drei Schritten aus der App nehmen:

1. **Nur lesen** — der Einsatz ist eingefroren.
2. **Ins Drive archivieren** — Bericht als PDF, vollständige Sicherung,
   Anhänge in einen eigenen Ordner, jede Datei geprüft.
3. **Löschen** (optional) — nur nach erneuter Prüfung der Archivdateien.

Alles in der Einsatzliste, je Einsatz über das Archiv-Symbol oder für mehrere
ausgewählte Einsätze in der Sammelleiste. Der Standardordner und die Liste der
archivierten Einsätze stehen im Reiter „Archiv" der Gruppe
(`/groups/<id>/archiv`).

Die Gruppenverwaltung ist in Reiter geteilt (`GroupTabs` im Layout unter
`src/app/groups/[groupId]/`): Mitglieder, Monitor, Standort, Archiv. Jeder
Reiter bleibt eine eigene Adresse; ohne `gruppe.manage` gibt es nur die
Mitglieder und keine Reiter.

Code: [`src/server/archive/`](../src/server/archive/) (Ablauf ohne I/O in
`archiveFirecall.ts`), Server Actions in
[`src/components/archive/archiveActions.ts`](../src/components/archive/archiveActions.ts).

## Berechtigung

Jeder Schritt verlangt **`gruppe.manage` in der Gruppe des Einsatzes**; der
globale Admin besteht die Prüfung ohnehin. Das ist dieselbe Hürde wie das
Löschen eines Einsatzes, und es ist die Rolle, die auch den Drive-Ordner der
Gruppe verwaltet. Gäste kommen nie durch (`actionFirecallPermissionRequired`).

Der bestehende JSON-Download an einem Einsatz (`FirecallExport`) ist davon
nicht berührt.

## Nur lesen

Felder am Einsatz: `readOnly`, `readOnlyAt`, `readOnlyBy`. Gesetzt und
aufgehoben nur per Server Action.

- **Die Firestore-Regeln setzen es durch.** `callNotReadOnly()` steckt in
  `callWriteAuthorized()` und damit in jeder Schreibregel unter `call/{id}`;
  das Einsatz-Dokument selbst ist nur noch für Admins änderbar (dort greift
  der allgemeine Admin-Zweig). Die Felder `readOnly*` und `archive` kann der
  Browser weder setzen noch ändern — nicht einmal ein Gruppen-Admin, damit
  der Archivvermerk nicht von Hand entstehen kann.
- **Die Oberfläche folgt.** `useFirecallWriteAccess` liefert für einen
  Einsatz auf „nur lesen" für alle falsch, die Kopfleiste zeigt einen Chip
  „Nur lesen". Live-Standort und Auto-Snapshot laufen nicht mehr.
- **Freigeben macht die Archivierung ungültig.** Wer einen archivierten
  Einsatz wieder bearbeitbar macht, verliert den Vermerk `archive` am
  Einsatz; der Ordner im Drive und der Vermerk der Gruppe bleiben. Ohne das
  könnte man nach der Archivierung weiterarbeiten und dann die Änderungen
  mitlöschen.

Warum der Zwischenschritt: Die Sicherung muss einen Stand abbilden, der sich
während des Exports und bis zum Löschen nicht ändert. Ohne Sperre könnte ein
Eintrag im Einsatztagebuch zwischen Zählung und Löschen dazukommen und still
verloren gehen.

## Archivieren

Ablauf (`archiveFirecall`), jeder Schritt bricht bei einem Befund ab und
schreibt dann **keinen** Vermerk:

1. **Sammeln** mit dem Admin-SDK im selben Format wie der Download
   (`FirecallExport`, [einsatz-backup.md](einsatz-backup.md)), aber immer
   vollständig: Verlauf, Audit-Log, Kostenersatz und alle Anhänge. Taucht
   unter dem Einsatz eine Untersammlung auf, die der Code nicht kennt, bricht
   er ab statt sie stillschweigend wegzulassen. Ein Anhang, der sich nicht
   laden lässt, bricht ab; ein Anhang, dessen Datei im Storage gar nicht mehr
   existiert, wird als Hinweis vermerkt (er wäre nach dem Löschen ohnehin nicht
   zu retten).
2. **Unabhängig zählen**: je Untersammlung eine `count()`-Aggregation gegen
   die Anzahl in der Sicherung. Sortiert wird im Speicher, nicht per
   `orderBy` — `orderBy` lässt Dokumente ohne das Feld stillschweigend weg.
3. **Anhänge hochladen**: Der Einsatz-Ordner entsteht (Name und Kennung
   siehe unten) und die Anhänge kommen
   als einzelne Dateien in den Ordner `Anhänge` — vor dem Bericht, damit das
   PDF in der Tabelle „Anhänge" jeden Dateinamen auf seine Datei im Drive
   verlinken kann (`attachmentUrl` im Berichtskontext). Zugeordnet wird über
   das eingebettete Objekt der Sicherung (`attachmentFileNames`), nicht über
   den Namen: Zwei Anhänge können gleich heißen und bekommen im Drive
   `_2`-Namen. Beim erneuten Archivieren überschreibt der Upload die Datei
   gleichen Namens, die ID und damit der Link bleiben. Scheitert danach der
   Bericht, liegen die Anhänge schon im Drive; der nächste Versuch nimmt
   dieselben Dateien. Der PDF-Export der Druckseite hat keine solchen Links,
   die Anhänge liegen dort nur in der Einsatzkarte.
   Die Anhänge stehen zusätzlich eingebettet in `backup.json` — ohne sie wäre
   die Sicherung nicht vollständig importierbar.
4. **Bericht**: Aus der Sicherung entsteht ein Berichtsmodell und daraus ein
   PDF (`@react-pdf/renderer`, in Blöcken zu 100 Zeilen gerendert und mit
   `pdf-lib` zusammengefügt, Kartenausschnitt aus basemap.at). Der Text des
   PDFs wird mit pdfjs zurückgelesen und **jede Angabe gesucht**, die das
   Modell als Pflicht markiert. Fehlt etwas, scheitert die Archivierung.
5. **Hochladen** in `<Standardordner>/<Jahr>/<Datum_Name>` oder, bei selbst
   gewähltem Ordner, direkt in `<gewählter Ordner>/<Datum_Name>`: `Einsatzbericht.pdf`,
   `backup.json`, neben dem Ordner `Anhänge` aus Schritt 3 der Ordner
   `Kostenersatz` mit einem Beleg je Berechnung und eine
   Verknüpfung „Fotos" auf den Drive-Fotoordner des Einsatzes. Bewusst nur
   **eine** JSON-Datei, die Sicherung im Format des Downloads: Sie lässt sich
   so direkt über „Einsatz importieren" einlesen. Ein eigenes Manifest gab es
   anfangs; Zählung, Prüfsummen und Hinweise stehen aber im Archivvermerk der
   App, was nicht im Archiv liegt, steht im PDF. Die Kartenkacheln kommen wie
   in der App von `mapsneu.wien.gv.at`, und zwar aus der Standardkarte der App
   („Basemap", `bmaphidpi`) statt der grauen: Der Bericht soll aussehen wie
   die Karte, die im Einsatz offen war. Diese Kacheln haben 512 px; die Karte
   entsteht mit doppelter Auflösung (800 × 500 Kartenpixel, 1600 × 1000 im
   Bild), damit Symbole und Schrift im PDF scharf bleiben.
   **Die Karte zeichnet die Elemente wie die App** (`mapFeatures.ts`,
   `staticMap.ts`): anfangs stand für jedes Element nur ein farbiger Punkt,
   was im Bericht nicht wiederzuerkennen war. Jetzt gibt es dieselben Symbole
   (Fahrzeugschild, taktische Zeichen, Marker mit Zeichen oder eigenem Bild,
   Rohre, Einsatzorte in der Statusfarbe), Linien und Leitungen samt
   Straßenverlauf, Flächen mit Füllung, Kreise in Metern und Zeichnungen.
   Damit Server und Browser nicht auseinanderlaufen, liegen Symbolgrößen,
   Ankerpunkte und die Wahl des Symbols in `src/common/mapIcons.ts` und die
   Geometrie der Linien in `src/common/connectionGeometry.ts` — beide ohne
   Leaflet und ohne `'use client'`; die Leaflet-Klassen bauen ihre Icons
   daraus (`leafletIcon`). Der Server rastert die Symbole mit sharp (SVG mit
   hoher Dichte) und legt sie als SVG-Ebene über die Kacheln. Gelöschte
   Elemente und solche ohne Punkte (`positions: "[]"`) fehlen — wie in der
   App.
   Für jede Datei vergleicht der Server MD5 und Größe laut Drive mit den
   lokalen Werten.
   Der Ordner des Einsatzes heißt `Datum_Name`, gefunden wird er aber über
   die Einsatz-ID in `appProperties.firecallId` (`ensureFirecallArchiveFolder`,
   `pickArchiveFolder`). Anfangs zählte nur der Name: Im ersten Testlauf
   landeten zwei Einsätze „test" vom selben Tag im selben Ordner, und der
   zweite überschrieb Bericht und Sicherung des ersten. Jetzt bekommt bei
   gleichem Namen der zweite Einsatz „Datum_Name (2)"; ein Ordner ohne
   Kennung gilt als belegt. Beim erneuten Archivieren wird der Ordner der
   letzten Archivierung (`archive.folderId`) wieder genommen, wenn er unter
   demselben Elternordner liegt und keinem anderen Einsatz gehört — so bleibt
   es auch nach einer Umbenennung des Einsatzes bei einem Ordner.
6. **Zurücklesen**: `backup.json` wird aus dem Drive geladen, geparst und
   erneut gegen die Zählung aus Schritt 2 und die Anhänge gehalten.
7. **Vermerk** `archive` am Einsatz und in `firecallArchive/{firecallId}`.

### Zielordner

Vor dem Archivieren fragt ein Dialog nach dem Zielordner, vorbelegt mit dem
Standardordner der Gruppe (`firecallArchiveConfig`). Bleibt er stehen, legt
der Server wie gewohnt den Jahresordner an. Ein anderer Ordner — ID oder
eingefügter Drive-Link — nimmt den Einsatz-Ordner direkt auf, ohne
Jahresebene: Wer selbst einen Ordner wählt, will den Einsatz genau dort
finden. Der Server prüft den gewählten Ordner wie beim Speichern des
Standardordners (`inspectDriveFolder`), bevor er etwas hochlädt. Ohne
Standardordner muss ein Ordner gewählt werden.

In der Sammelaktion gilt die Wahl für alle ausgewählten Einsätze. Bleibt der
Standardordner stehen, nimmt jeder Einsatz den seiner eigenen Gruppe.
Vorbelegt ist dabei der Standardordner der Gruppe des ersten Einsatzes. Hat die
Gruppe eines anderen Einsatzes keinen eigenen, nimmt er den angezeigten Ordner
als Ausweichordner (`fallbackFolder` an `archiveFirecallToDrive`), ebenfalls mit
Jahresordner, nachdem der Server den Ordner geprüft hat. Sonst scheiterte genau
dieser Einsatz an „kein Archivordner eingetragen", obwohl der Dialog einen Ordner
gezeigt hat. Die Wahl trifft `resolveArchiveTarget`
(`src/server/archive/archiveTarget.ts`).

Der gewählte Ordner steht im Vermerk (`archive.folderId`); das Löschen prüft
gegen genau diesen Ordner.

Erneutes Archivieren lädt die Dateien als neue Version derselben Datei hoch,
statt Dubletten anzulegen.

### Drive-Picker

Ordner lassen sich im Archiv-Dialog und beim Standardordner auch über
„Im Drive auswählen" suchen statt als ID einfügen
(`DriveFolderPicker`, Server Action `listArchiveDriveFolders`,
`src/server/drive/listFolders.ts`). Der Picker zeigt zuerst die Shared Drives
und darunter nur Ordner, keine Dateien.

Ist nicht das ganze Shared Drive, sondern nur ein Ordner darin mit dem
Dienstkonto geteilt, findet `drives.list` ihn nicht (nur Drives mit
Mitgliedschaft), und `sharedWithMe` liefert Ordner aus Shared Drives auch
nicht — ausprobiert mit einer Freigabe als Content-Manager nur am Ordner. Die
oberste Ebene fragt deshalb zusätzlich `'<Dienstkonto>' in writers` ab
(Korpus `user`) und zeigt diese Ordner unter den Drives. Bewusst `writers` und
nicht `readers`: Letzteres liefert alles, was das Konto über eine
Lesefreigabe sieht — im Objektplan-Drive über hundert Ordner, in die das
Archiv ohnehin nicht schreiben kann.

Als Ausweg nimmt der Picker oben einen Link oder eine ID und öffnet den Ordner
direkt (`openArchiveDriveFolder`). `files.get` auf die ID funktioniert auch
ohne Mitgliedschaft im Drive. Nur der Name des Drives bleibt dann verborgen —
`inspectDriveFolder` liefert ihn deshalb optional, sonst scheiterten Speichern
und Archivieren an einem solchen Ordner. Ein Ordner aus „Meine Ablage"
(`driveId` fehlt) wird mit eigener Meldung abgelehnt.

Unter dem Ordnerfeld im Archiv-Dialog und in den Archiv-Einstellungen steht
der **Name** des Ordners (`useDriveFolderName`): Eine ID sagt niemandem, wohin
archiviert wird. Der Name kommt über dasselbe `openArchiveDriveFolder`, mit
kurzer Verzögerung nach dem Tippen; ein Ordner aus dem Picker bringt seinen
Namen mit. Ist er nicht erreichbar, steht dort gleich die Fehlermeldung statt
erst beim Archivieren.

Picker und Archiv-Einstellungen zeigen die **Adresse des Dienstkontos** zum
Kopieren (`DriveShareHint`, `driveServiceAccountEmail` in
`src/server/auth/driveAuth.ts`): aus `GOOGLE_SERVICE_ACCOUNT`, sonst auf Cloud
Run aus den Laufzeit-Anmeldedaten. Lokal mit Benutzer-ADC gibt es keine
Adresse, dann fehlt der Hinweis. Ordner in „Meine Ablage" taugen nicht: Ein
Dienstkonto hat dort keinen Speicherplatz, Uploads scheitern.

Er läuft bewusst über das **Dienstkonto** und nicht über den Google Picker im
Browser, den es für die frühere Sheet-Anbindung gab: Hochladen tut das
Dienstkonto. Der Google Picker zeigt das Drive des angemeldeten Nutzers samt
„Meine Ablage" — ein Ordner daraus fiele erst beim Archivieren als nicht
erreichbar auf. Außerdem bräuchte er ein OAuth-Token des Nutzers mit
Drive-Scope und die Picker API am Browser-Key (siehe docs/api-keys.md).

Folge: Wer `gruppe.manage` in irgendeiner Gruppe hat, sieht die **Ordnernamen**
aller Shared Drives, in denen das Dienstkonto Mitglied ist, auch die anderer
Gruppen, und kann jeden davon als Ziel wählen. Dateien sieht er nicht. Das
galt schon vor dem Picker: Eine eingefügte ID prüft der Server nur auf
Erreichbarkeit durch das Dienstkonto, nicht auf die Gruppe.

### Warum das PDF am Server entsteht

Der frühere PDF-Export der Druckseite (`html2pdf` im Browser) taugte nicht als Archiv:

- Sie rendert die ganze Seite in ein Canvas. Große Einsätze sprengen die
  Canvas-Grenze des Browsers, und das PDF hat dann leere oder abgeschnittene
  Seiten, ohne dass es jemand merkt.
- Chat, Kostenersatz und Elemente unbekannter Typen (etwa Einsatzorte als
  Element oder Typen ohne eigene Darstellung) fehlen dort.
- Ihr Ergebnis lässt sich nicht prüfen.

Der Archivbericht nimmt deshalb **alles** aus der Sicherung auf: Fakten,
Einsatzmittel, Besatzung, alle Elemente der Lage mit ihren übrigen Feldern
(„Weitere Angaben" — auch Felder, die erst später dazukommen), Tagebuch,
Geschäftsbuch, Einsatzorte, Atemschutz, Geräte und Material, Messungen, Chat,
Kostenersatz, Ebenen, Kartenebenen, Anhänge, gelöschte Elemente, Verlauf und
eine Zusammenfassung des Audit-Logs. Das PDF ist deutsch, unabhängig von der
Sprache des Benutzers — es ist ein Dokument der Feuerwehr. Querformat, weil
die breiten Tabellen (Einsatztagebuch mit acht Spalten, „Weitere Angaben")
darauf lesbar bleiben.

### PDF-Export der Druckseite

Es gibt nur **einen** PDF-Export. Der Knopf „PDF" auf der Druckseite lädt
denselben Bericht vom Server (`GET /api/einsatz/<id>/bericht`,
`renderFirecallReportPdf`); der frühere Export im Browser (`html2pdf.js`) ist
entfernt. „Drucken" bleibt der Druck der Seite über den Browser.

Unterschiede zum Archiv: Jeder, der den Einsatz sehen darf, auch ein Gast,
bekommt den Bericht. Den Kostenersatz nimmt er nur mit `kostenersatz.use` in
der Gruppe des Einsatzes auf, wie die Firestore-Regeln. Anhänge lädt der
Export nicht herunter (`attachmentData: false`), der Bericht nennt nur ihre
Namen. Die Prüfung gegen Firestore und das Zurücklesen des Textes gehören
zum Archivieren vor dem Löschen und entfallen hier. Statt „Archiviert" steht
„Erstellt" im Kopf.

### Kostenersatz-Belege

Je Kostenersatz-Berechnung legt das Archiv zusätzlich den Beleg als PDF in den
Unterordner `Kostenersatz` — denselben, den der Kostenersatz-Download liefert
(`renderKostenersatzPdf` in `src/server/kostenersatz/`, auch von
`/api/kostenersatz/pdf` genutzt). Jeder Beleg wird wie die übrigen Dateien
per MD5 geprüft und steht in `archive.files`. Fehlen der Gruppe Absender oder
Bankverbindung (siehe [gruppen-stammdaten.md](gruppen-stammdaten.md)), entsteht
kein Beleg; das Archiv vermerkt eine Warnung und bricht nicht ab, denn die
Berechnung steht vollständig in Sicherung und Bericht.

### Grenzen der Laufzeit

Cloud Run beendet eine Anfrage nach 300 s und hat 1 GiB Speicher. Anhänge über
zusammen 150 MB (`ARCHIVE_MAX_ATTACHMENT_BYTES`) lehnt die Archivierung
deshalb ab, statt mitten im Upload abzubrechen. Die Sammelaktion arbeitet die
Einsätze nacheinander ab, jeder in einer eigenen Anfrage.

## Löschen

Nur für Einsätze auf „nur lesen" mit gültigem Vermerk. Vor dem Löschen
(`verifyArchiveBeforeDelete`):

- jede Datei im Drive existiert noch und hat dieselbe MD5 wie beim Archivieren;
- `backup.json` wird erneut geladen und gegen den **jetzigen** Stand in
  Firestore gezählt — kam etwas dazu (etwa per Admin-SDK), bleibt der Einsatz.

Dann zuerst der Storage (`firecall/<id>/`), danach
`firestore.recursiveDelete` auf das Einsatz-Dokument. In dieser Reihenfolge,
weil ein gescheiterter Storage-Schritt sich wiederholen lässt, solange der
Einsatz noch steht; umgekehrt blieben Dateien zurück, die niemand mehr einem
Einsatz zuordnet. Der Vermerk in `firecallArchive` bleibt mit `status:
'deleted'` — die Gruppenseite zeigt so weiter, wo der Einsatz liegt.

Zurückholen geht über „Einsatz importieren" mit der `backup.json` aus dem
Drive; das ergibt wie jeder Import eine bearbeitbare Kopie.

### Was nach dem Löschen bleibt

- Fotos im Drive (der Einsatz-Fotoordner bleibt, das Archiv verknüpft ihn).
- Gruppendaten mit Einsatzbezug: Fahrtenbuch, Füllprotokoll, Mängel,
  Atemschutz-Stammdaten, Bestand und Buchungen der Geräte.
- `livelocation` wird nicht gesichert, aber mitgelöscht (siehe
  [einsatz-backup.md](einsatz-backup.md)).

## Einrichtung

- Standardordner im Reiter „Archiv" der Gruppe als ID oder Drive-Link
  eintragen. Gespeichert in `firecallArchiveConfig/{groupId}`. Er ist nur die
  Vorbelegung; beim Archivieren lässt sich ein anderer Ordner wählen.
- Der Ordner muss in einem **Shared Drive** liegen, in dem das Dienstkonto
  der Einsatzkarte Mitglied mit Schreibrecht ist (wie beim Fotoordner, siehe
  [einsatz-drive-fotos.md](einsatz-drive-fotos.md)). Dateien eines
  Dienstkontos im „Meine Ablage" eines Benutzers scheitern am Kontingent.

## Bekannte Lücken

- Die Admin-Regel erlaubt globalen Admins weiter direktes Schreiben in einen
  Einsatz auf „nur lesen". Vor dem Löschen fällt das über die erneute Zählung
  auf, nicht aber eine *Änderung* eines bestehenden Dokuments.
- `POST /api/einsatz` (BlaulichtSMS) kann einem Einsatz auf „nur lesen" per
  Admin-SDK noch Alarm-IDs anhängen.
