# Zeitverlauf eines Einsatzes

In der Seitenleiste der Karte spielt „Einsatz zurückspielen" den Einsatz über die Zeit ab: Karte,
Ebenen, Einsatzorte und Tagebuch zeigen den Stand zum gewählten Zeitpunkt.

Die Karte „Einsatz zurückspielen" steht als normaler Bereich unter dem Einsatztagebuch. Aufklappen
startet, Zuklappen führt zum aktuellen Stand zurück. Anders als beim Tagebuch wird das Aufklappen
bewusst nicht gemerkt, sonst stünde die Karte nach dem Öffnen im Rückblick.

## Woher die Stände kommen

`buildTimeline` (`src/common/firecallTimeline.ts`) rechnet jedes Element **rückwärts vom heutigen
Dokument** und nimmt dabei Eintrag für Eintrag des Audit-Logs zurück.

- **Warum nicht aus den Verlaufs-Snapshots?** Sie entstehen nur alle paar Minuten und nur, solange
  jemand die App offen hat. Das Audit-Log kennt jede einzelne Änderung.
- **Warum rückwärts?** Der heutige Stand ist der einzige, der sicher stimmt. Elemente werden nur als
  gelöscht markiert, das Dokument ist also immer da. Fehlt eine Änderung im Log, sieht es so aus, als
  wäre der Wert immer so gewesen; das Element fehlt aber nicht.
- Elemente ohne Log-Eintrag für das Anlegen (etwa Messpunkte einer Aufzeichnung) erscheinen ab
  `created`, sonst `datum`. Ohne jede Zeit sind sie von Anfang an da.

## Schritte statt Zeitachse

Der Regler läuft über **Schritte**, nicht über Minuten. Einsätze haben lange Pausen, und auf einer
echten Zeitachse lägen die Änderungen der ersten halben Stunde auf wenigen Pixeln. Aufeinanderfolgende
Änderungen derselben Art am selben Elementtyp mit höchstens 30 Sekunden Abstand sind ein Schritt,
sonst wäre jede Aufzeichnung hunderte Schritte lang.

Geladen wird einmal beim Start (`loadTimeline`), ohne Listener: Eine Änderung von jemand anderem darf
die Schritte nicht unter der Maus verschieben.

## Lesen über `useFirecallRecords`

Wer Elemente, Ebenen oder Tagebucheinträge **anzeigt**, liest sie über
`src/hooks/useFirecallRecords.ts`. Der Hook liefert je nach Zustand den aktuellen Stand, einen
Verlaufs-Snapshot oder den Schritt des Zeitverlaufs. Ein direkter `useFirebaseCollection` auf `item`
oder `layer` würde heute und damals auf einer Karte mischen.

`useFirecallLocations` liefert den alten Stand nur mit `{ replayed: true }`. Die übrigen Verwender
schreiben Einsatzorte und brauchen den aktuellen.

## Nur ansehen

- `historyModeActive` ist auch im Zeitverlauf `true`, damit gelten alle Sperren des Verlaufsmodus.
  `historyId` fehlt dabei: `historyModeActive && !historyId` heißt „Zeitverlauf".
- „Wiederherstellen" gibt es hier nicht. Die Werte stammen aus dem bereinigten Audit-Log und sind zum
  Zurückschreiben nicht genau genug. Dafür gibt es die Snapshots
  ([audit-log-und-wiederherstellen.md](audit-log-und-wiederherstellen.md)).
- Der Zeitverlauf endet beim Verlassen der Karte, auch wenn er gerade noch lädt. Sonst stünde auf
  einer anderen Seite unbemerkt ein alter Stand.

## Was nicht zurückgespielt wird

- Striche von Zeichnungen (es erscheinen die heutigen), Besatzung, Atemschutztrupps, Live-Standorte,
  Geschäftsbuch
- Änderungen, die nicht im Audit-Log stehen
- Auf dem Handy fehlt der Regler, weil es dort keine Seitenleiste gibt
