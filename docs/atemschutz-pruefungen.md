# Atemschutz-Prüfungen

Seite `/atemschutz/pruefungen` (Issue #763): wiederkehrende Prüfungen von
Pressluftatmern, Masken und Flaschen, als Nachweis für die Inspizierung.

| Aufgabe | Datei |
| --- | --- |
| Typen, Prüfung der Eingabe, Fälligkeit (rein) | [`src/common/atemschutzInspection.ts`](../src/common/atemschutzInspection.ts) |
| Server Actions | [`inspectionActions.ts`](../src/components/Atemschutz/inspectionActions.ts) |
| Jahresbericht als Datenmodell | [`inspectionExportModel.ts`](../src/components/Atemschutz/inspectionExportModel.ts) |
| Übersicht | [`InspectionPage.tsx`](../src/components/Atemschutz/InspectionPage.tsx) |
| Seite einer Prüfung, `/atemschutz/pruefungen/<Gruppe>/<ID>` | [`InspectionDetailPage.tsx`](../src/components/Atemschutz/InspectionDetailPage.tsx), [`useInspection.ts`](../src/hooks/useInspection.ts) |
| Prüfarten der Gruppe | [`InspectionTypeSettings.tsx`](../src/components/Atemschutz/admin/InspectionTypeSettings.tsx) |

## Führendes System

Sybos kennt für Atemschutz keine Prüfungen. Die Einsatzkarte ist deshalb nicht
Vorerfassung, sondern der einzige Ort des Nachweises — ein Übertrag nach Sybos
ist nicht vorgesehen.

## Ablauf: starten, gemeinsam prüfen, abschließen

Eine Prüfung umfasst viele Geräte, und mehrere Personen arbeiten gleichzeitig
daran. Sie ist deshalb eine Seite mit eigenem Link und kein Dialog.

1. **Starten** legt das Dokument unter `groups/{groupId}/atemschutzPruefung` mit
   `status: 'open'` und leerer Geräteliste an.
2. **Prüfen:** Jedes Gruppenmitglied fügt Geräte hinzu und bewertet. Jede
   Eingabe wird sofort gespeichert und erscheint live bei den anderen.
3. **Abschließen** (`status: 'closed'`) macht daraus den Nachweis. Erst dann
   zählt die Prüfung für Fälligkeit und Jahresbericht, erst dann entstehen die
   Mängel, und erst dann gibt es ein PDF. Jeder Punkt muss bewertet sein.
4. **Wieder öffnen** erlaubt Korrekturen. Bis zum neuerlichen Abschluss ist die
   Prüfung kein Nachweis, das Gerät erscheint also wieder als fällig.

Dokumente ohne `status` gelten als abgeschlossen.

### Gleichzeitig arbeiten

Gesendet wird nie das ganze Dokument, sondern ein einzelner Schritt
(`InspectionChange`: „Punkt X an Gerät Y ist i.O."). Der Server wendet ihn in
einer Transaktion auf den **aktuellen** Stand an. Zwei Personen überschreiben
einander daher nur, wenn sie denselben Punkt bewerten — dann gilt der spätere.

Dieselbe Funktion `applyInspectionChange` läuft im Browser: Die eigene Eingabe
ist sofort sichtbar und liegt über dem Stand aus dem Snapshot, bis dieser sie
enthält. Das zeigt `revision`, die mit jeder Änderung steigt. Lehnt der Server
ab, verschwindet die Eingabe wieder, und die Seite nennt den Grund.

Der Abschluss bricht ab, wenn sich die Prüfung währenddessen geändert hat: Sonst
stünde im Nachweis etwas, das niemand kontrolliert hat.

### Wer geprüft hat

Der Name steht je Gerät (`inspectorNames`), bei Zusammenarbeit auch mehrere. Er
kommt aus dem Feld „Ich prüfe als", gespeichert im `localStorage` des Geräts,
nicht aus der Anmeldung: Mehrere Geräte teilen sich ein Konto, und die
Druckprüfung macht eine externe Prüfstelle. Wer abgeschlossen hat, steht getrennt
davon in `closedByName`.

### Kopierte Angaben

**Gerätename und Prüfpunkte werden kopiert.** Ändert jemand später die Prüfart
oder die Stammdaten, darf sich nicht ändern, was damals geprüft wurde. Für
bereits enthaltene Geräte gelten die kopierten Punkte, nur neu hinzugefügte
bekommen die heutigen.

Jeder Punkt braucht eine Bewertung; vorbelegt ist nichts. „Offene Punkte i.O."
setzt den Rest eines Geräts mit einem Klick. Sind alle Punkte „entfällt",
lehnt der Server den Abschluss ab — sonst gälte ein nicht geprüftes Gerät als bestanden.

Geprüft werden nur Geräte der eigenen Gruppe, anders als im Füllprotokoll: Der
Nachweis gehört zum Eigentümer des Geräts.

## Prüfarten

Je Gruppe in `groupConfig/atemschutzPruefarten`, gepflegt unter Atemschutz →
ATS-Ausrüstung → „Prüfarten". Ohne Dokument gilt `DEFAULT_INSPECTION_TYPES`. Ein
Gerätetyp gehört zu einer Prüfart, sobald er dort einen Prüfpunkt hat. Eine
Einheit am Prüfpunkt macht daraus einen Messwert. Grenzwerte stehen im Text des
Prüfpunkts; die App bewertet Messwerte nicht.

### Vorbelegung und ihre Quelle

Ausgelegt auf Dräger PSS AirBoss, Masken FPS 7000 und Panorama Nova
(Normal- und Überdruck) sowie Flaschen aus Stahl und Composite. Fristen und
Grenzwerte stammen aus der
[Dienstanweisung 3.3.2 (01/24) des NÖ Landesfeuerwehrverbands](https://webshop-b2b.n.feuerwehr.gv.at/product-file/supporting-files/72/531334/3-3-2_Wartung_und_Instandhaltung_von_Atem-_und_K%C3%B6rperschutzausr%C3%BCstung_2024-01.pdf),
deren Fristen laut Dokument Dräger, Interspiro und MSA autorisiert haben.

| Prüfart | Intervall | Geräte |
| --- | --- | --- |
| Monatsprüfung | 1 Monat | Pressluftatmer, Flaschen; Masken nur bei Bedarf |
| Prüfung nach Gebrauch | keines | alle |
| Jahresprüfung | 12 Monate | Pressluftatmer mit Lungenautomat, Masken; Flaschen nur bei Bedarf |
| O-Ring Hochdruckanschluss | 2 Jahre | Pressluftatmer |
| Teiletausch Maske und Lungenautomat | 5 Jahre | Masken, Pressluftatmer |
| Grundüberholung | 10 Jahre | Pressluftatmer |
| Druckprüfung | Composite 5, Stahl 10 Jahre | Flaschen |
| Ventilservice | 10 Jahre | Flaschen |

Offen und vor der Verwendung zu klären:

- Die Dienstanweisung gilt für Niederösterreich. Eine burgenländische Vorgabe
  war öffentlich nicht zu finden.
- Vorrang hat die Gebrauchsanweisung des Herstellers. Für die Grundüberholung
  nennt die Dienstanweisung je nach Hersteller auch 6 oder 9 Jahre. Für den
  Teiletausch der FPS 7000 führt Dräger Spalten mit 2, 4 und 6 Jahren; welche
  Frist für welches Teil gilt, ist nicht geprüft.
- Masken, die luftdicht verpackt und nicht im Fahrzeug lagern, sind erst nach
  2 Jahren fällig. Die Vorbelegung rechnet für alle mit einem Jahr.
- Die Frist einer Flasche steht verbindlich auf der Flasche selbst.

Normal- und Überdruck sind kein eigenes Merkmal des Geräts. Die Punkte, die nur
eine Variante betreffen, tragen sie im Namen; bei der anderen ist „entfällt" zu
wählen.

### Mitprüfen ohne Frist (`optional`)

Bei einer Prüfung liegen Pressluftatmer, Maske und Flasche zusammen auf dem
Tisch, ihre Fristen sind aber verschieden: Masken sind jährlich zu prüfen, nicht
monatlich. Gerätetypen in `optional` lassen sich deshalb hinzufügen und
bewerten, werden durch diese Prüfart aber nie fällig. Im Jahresbericht bleibt
ihre Zelle ohne Prüfung leer.

### Nur bestimmte Geräte (`only`, `except`)

Stahl und Composite sind derselbe Gerätetyp mit verschiedenen Fristen. Eine
Prüfart lässt sich deshalb auf Geräte einschränken, deren Material oder
Bezeichnung ein Wort enthält, oder nimmt solche aus. Die Prüfart für Composite
ist als „alles außer Stahl" angelegt: Fehlt das Material, gilt die **kürzere**
Frist, und keine Flasche fällt aus der Überwachung.

## Fälligkeit

Gerechnet wird im Browser aus allen Prüfungen, nicht aus einem gepflegten Feld
am Gerät: So stimmt sie nach Nachtragen, Ändern und Löschen von selbst. Die
Abfrage hat deshalb kein Limit — die letzte Druckprüfung liegt Jahre zurück.

- Die Frist läuft ab der letzten **bestandenen** Prüfung.
- War die letzte Prüfung nicht bestanden, bleibt das Gerät auf „Mangel", bis es
  eine Prüfung derselben Art besteht. Ein behobener Eintrag in der Mängelliste
  allein genügt nicht.
- „Bald fällig" beginnt 30 Tage vorher, bei monatlichen Prüfungen 7 Tage.
- Prüfarten ohne Intervall, Gerätetypen in `optional` und ausgeschiedene Geräte
  erscheinen nicht.

## Mangel

Ein nicht bestandenes Gerät erzeugt einen Mangel in `groups/{groupId}/mangel`,
beim Abschluss und im selben Schreibvorgang. Nach dem Wieder-Öffnen entsteht
kein zweiter (`mangelId` am Gerät). Fotos werden in den Ordner des Mangels **kopiert**: Wer den
Mangel löscht, löscht dessen Dateien, und der Nachweis muss seine behalten. Wird
eine Prüfung gelöscht, bleibt der Mangel bestehen.

## Rechte und Speichern

| | Mitglied | `atemschutz.pruefen` |
| --- | --- | --- |
| Lesen, ausdrucken | ja | ja |
| Geräte hinzufügen, bewerten, Bemerkung, Fotos | ja, solange offen | ja, solange offen |
| Noch nicht bewertetes Gerät entfernen | ja | ja |
| Bewertetes Gerät entfernen, Datum ändern | nein | ja |
| Starten, abschließen, wieder öffnen, löschen, Prüfarten | nein | ja |

`atemschutz.pruefen` haben die Rollen Atemschutzwart und Gruppen-Admin (siehe
[berechtigungen.md](berechtigungen.md)). Die Gerätestammdaten bleiben beim
Gruppen-Admin.

Geschrieben wird nur über Server Actions, also mit Verbindung; ohne Netz sind die
Felder gesperrt. Löschen setzt `deleted`; Dokument und Fotos bleiben erhalten.

## Fotos

Bis zu zehn je Prüfung und je Gerät unter
`groups/{groupId}/atemschutzPruefung/{id}/`. Hochgeladen
wird sofort nach der Auswahl. Gelesen wird über
signierte URLs wie bei den Mangel-Bildern.

## PDF

- **Einzelprüfung:** Hochformat mit Logo, allen Punkten, Fotos und
  Unterschriftszeile, bei mehreren Prüfern mit dem Namen je Gerät. Gedruckt werden JPEG und PNG bis 5 MB, höchstens 24 Fotos,
  weil react-pdf alle zugleich im Speicher hält. Fehlende Fotos nennt das Blatt.
- **Jahresbericht:** im Tabellenlayout des Füllprotokolls. Zuerst je Gerät Anzahl
  und letzter Stand jeder Prüfart — auch für nie geprüfte Geräte —, mit einer
  Tabelle je Gerätetyp („–" heißt nicht geprüft, leer heißt: für dieses
  Gerät nicht vorgeschrieben), danach alle Prüfungen nach Datum. Er enthält immer das ganze Jahr, unabhängig vom
  Filter der Liste.

## Was fehlt

Erinnerungen per E-Mail oder Push.
