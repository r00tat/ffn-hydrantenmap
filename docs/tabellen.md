# Tabellen

Rund 45 Dateien bauen eine eigene MUI-Tabelle. Damit sie gleich aussehen, gibt es zwei
Stufen.

## Grundoptik im Theme

[theme.ts](../src/components/providers/theme.ts) gilt für **jede** MUI-Tabelle, ohne dass
eine Seite etwas dafür tut: Die Zeile unter dem Mauszeiger wird hervorgehoben, die
Kopfzeile ist grau hinterlegt, lange Wörter brechen um. Eine Zeile ohne Eintrag dahinter
(Eingabezeile, „keine Einträge") schaltet die Hervorhebung mit `hover={false}` ab.

Im Theme steht `break-word` und nicht `anywhere`: `anywhere` verkleinert auch die
Mindestbreite, und der Browser drückt schmale Spalten dann auf einzelne Buchstaben zusammen.

## `DataTable` für Listen von Einträgen

[DataTable.tsx](../src/components/common/DataTable.tsx) vereint, was vorher je Seite anders
gelöst war: Sortieren über die Spaltenköpfe (`useTableSort`), schmale Spalten für Nummer,
Zeit und Knöpfe (`tight`), eine Eingabezeile (`input`), Anker und Hervorhebung für die
Suche, eine farbige Kante für Offenes (orange) und Erledigtes (grün) (`rowState`). Unter `md` wird aus jeder Zeile eine
Karte (`renderCard`), weil eine Tabelle am Handy waagrechtes Scrollen erzwingt; sortiert
wird dort über ein Auswahlfeld.

Verwendet wird sie im **Einsatztagebuch** und im **Geschäftsbuch**. Beide waren vorher ein
`Grid` ohne Zeilen, deshalb gab es dort keinen Hover, und die Spalten brachen am Tablet
versetzt um. Titel und Text teilen sich wie im Druck eine Spalte
([LogEntryCells.tsx](../src/components/pages/LogEntryCells.tsx)).

Ebenso in der **Mängelliste**, in der **Benutzerverwaltung**, unter **Personal** und bei
den **Einsatzorten**. Was sie
dafür zusätzlich kann:

- `striped` hinterlegt jede zweite Zeile. Nur für Personal: breite Tabelle, wenig Text,
  viele Haken — dort verliert das Auge sonst die Zeile. Die Haken sortieren mit, wer das
  Merkmal hat, steht zuerst.
- `renderRow` überlässt die ganze Zeile dem Aufrufer, die Spalten liefern nur die Köpfe.
  Bei den Einsatzorten besteht jede Zeile aus Eingabefeldern, die gemeinsam speichern
  (verzögert, samt Adresssuche); dieser Zustand gehört der Zeile und lässt sich nicht auf
  einzelne Zellen aufteilen. `renderCard` bringt dann auch den Rahmen selbst mit.
- `maxHeight` lässt die Kopfzeile beim Scrollen stehen.

Die Eingabezeile für einen neuen Einsatzort ist die letzte Zeile der Liste und immer
**dasselbe Objekt** (`NEW_LOCATION`): Die Zeile übernimmt einen geänderten `location`-Wert,
ein je Rendern neu gebautes Objekt löschte bei jeder Aktualisierung die halbfertige Eingabe.

Neue Listen nehmen `DataTable`. Bestehende Tabellen stellt um, wer ohnehin an ihnen
arbeitet. Einsätze (Auswahl mehrerer Zeilen, Dialoge je Zeile) und Fahrtenbuch (eigene
Karten) haben schon beides und bleiben, wie sie sind.
