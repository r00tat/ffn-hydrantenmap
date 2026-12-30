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
Suche, eine farbige Kante für Offenes (`rowState`). Unter `md` wird aus jeder Zeile eine
Karte (`renderCard`), weil eine Tabelle am Handy waagrechtes Scrollen erzwingt; sortiert
wird dort über ein Auswahlfeld.

Verwendet wird sie im **Einsatztagebuch** und im **Geschäftsbuch**. Beide waren vorher ein
`Grid` ohne Zeilen, deshalb gab es dort keinen Hover, und die Spalten brachen am Tablet
versetzt um. Titel und Text teilen sich wie im Druck eine Spalte
([LogEntryCells.tsx](../src/components/pages/LogEntryCells.tsx)).

Neue Listen nehmen `DataTable`. Bestehende Tabellen stellt um, wer ohnehin an ihnen
arbeitet. Einsätze (Auswahl mehrerer Zeilen, Dialoge je Zeile) und Fahrtenbuch (eigene
Karten) haben schon beides und bleiben, wie sie sind.
