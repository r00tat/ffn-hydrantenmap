# Atemschutz-Prüfungen

Seite `/atemschutz/pruefungen` (Issue #763): wiederkehrende Prüfungen von
Pressluftatmern, Masken und Flaschen, als Nachweis für die Inspizierung.

| Aufgabe | Datei |
| --- | --- |
| Typen, Prüfung der Eingabe, Fälligkeit (rein) | [`src/common/atemschutzInspection.ts`](../src/common/atemschutzInspection.ts) |
| Server Actions | [`inspectionActions.ts`](../src/components/Atemschutz/inspectionActions.ts) |
| Jahresbericht als Datenmodell | [`inspectionExportModel.ts`](../src/components/Atemschutz/inspectionExportModel.ts) |
| Seite und Dialog | [`InspectionPage.tsx`](../src/components/Atemschutz/InspectionPage.tsx), [`InspectionDialog.tsx`](../src/components/Atemschutz/InspectionDialog.tsx) |
| Prüfarten der Gruppe | [`InspectionTypeSettings.tsx`](../src/components/Atemschutz/admin/InspectionTypeSettings.tsx) |

## Führendes System

Sybos kennt für Atemschutz keine Prüfungen. Die Einsatzkarte ist deshalb nicht
Vorerfassung, sondern der einzige Ort des Nachweises — ein Übertrag nach Sybos
ist nicht vorgesehen.

## Eine Prüfung, mehrere Geräte

Geprüft wird in einem Durchgang: Gerät, Maske und Flaschen. Ein Dokument unter
`groups/{groupId}/atemschutzPruefung` trägt Prüfart, Datum, Prüfer und die Liste
der Geräte. Prüfer ist ein freies Namensfeld mit Vorschlägen aus dem Personal:
Die Druckprüfung der Flaschen macht eine externe Prüfstelle. Wer erfasst hat,
steht getrennt davon in `createdBy`.

**Gerätename und Prüfpunkte werden kopiert.** Ändert jemand später die Prüfart
oder die Stammdaten, darf sich nicht ändern, was damals geprüft wurde. Beim
Bearbeiten gelten für bereits enthaltene Geräte die kopierten Punkte, nur neu
hinzugefügte bekommen die heutigen.

Jeder Punkt braucht eine Bewertung; vorbelegt ist nichts. „Offene Punkte i.O."
setzt den Rest eines Geräts mit einem Klick. Sind alle Punkte „entfällt",
lehnt der Server ab — sonst gälte ein nicht geprüftes Gerät als bestanden.

Geprüft werden nur Geräte der eigenen Gruppe, anders als im Füllprotokoll: Der
Nachweis gehört zum Eigentümer des Geräts.

## Prüfarten

Je Gruppe in `groupConfig/atemschutzPruefarten`, gepflegt unter Atemschutz →
ATS-Ausrüstung → „Prüfarten". Ohne Dokument gilt `DEFAULT_INSPECTION_TYPES`.
Diese Vorbelegung ist ein Ausgangspunkt und **kein geprüfter Normstand**. Ein
Gerätetyp gehört zu einer Prüfart, sobald er dort einen Prüfpunkt hat. Eine
Einheit am Prüfpunkt macht daraus einen Messwert.

## Fälligkeit

Gerechnet wird im Browser aus allen Prüfungen, nicht aus einem gepflegten Feld
am Gerät: So stimmt sie nach Nachtragen, Ändern und Löschen von selbst. Die
Abfrage hat deshalb kein Limit — die letzte Druckprüfung liegt Jahre zurück.

- Die Frist läuft ab der letzten **bestandenen** Prüfung.
- War die letzte Prüfung nicht bestanden, bleibt das Gerät auf „Mangel", bis es
  eine Prüfung derselben Art besteht. Ein behobener Eintrag in der Mängelliste
  allein genügt nicht.
- „Bald fällig" beginnt 30 Tage vorher, bei monatlichen Prüfungen 7 Tage.
- Prüfarten ohne Intervall und ausgeschiedene Geräte erscheinen nicht.

## Mangel

Ein nicht bestandenes Gerät erzeugt einen Mangel in `groups/{groupId}/mangel`,
im selben Schreibvorgang. Beim Bearbeiten entsteht kein zweiter
(`mangelId` am Gerät). Fotos werden in den Ordner des Mangels **kopiert**: Wer den
Mangel löscht, löscht dessen Dateien, und der Nachweis muss seine behalten. Wird
eine Prüfung gelöscht, bleibt der Mangel bestehen.

## Rechte und Speichern

Lesen und Ausdrucken darf jedes Mitglied. Erfassen, Ändern, Löschen und die
Prüfarten brauchen `atemschutz.pruefen` — Rolle Atemschutzwart oder
Gruppen-Admin (siehe [berechtigungen.md](berechtigungen.md)). Die
Gerätestammdaten bleiben beim Gruppen-Admin.

Geschrieben wird nur über Server Actions, also mit Verbindung. Ein begonnenes
Formular liegt im `localStorage` des Geräts und wird beim nächsten Öffnen
wiederhergestellt, ohne Fotos. Löschen setzt `deleted`; Dokument und Fotos
bleiben erhalten.

## Fotos

Bis zu zehn je Prüfung und je Gerät unter
`groups/{groupId}/atemschutzPruefung/{id}/`. Der Browser vergibt die ID der
Prüfung vorab, weil die Dateien vor dem Dokument liegen müssen. Gelesen wird über
signierte URLs wie bei den Mangel-Bildern.

## PDF

- **Einzelprüfung:** Hochformat mit Logo, allen Punkten, Fotos und
  Unterschriftszeile. Gedruckt werden JPEG und PNG bis 5 MB, höchstens 24 Fotos,
  weil react-pdf alle zugleich im Speicher hält. Fehlende Fotos nennt das Blatt.
- **Jahresbericht:** im Tabellenlayout des Füllprotokolls. Zuerst je Gerät Anzahl
  und letzter Stand jeder Prüfart — auch für nie geprüfte Geräte —, danach
  alle Prüfungen nach Datum. Er enthält immer das ganze Jahr, unabhängig vom
  Filter der Liste.

## Was fehlt

Erinnerungen per E-Mail oder Push.
