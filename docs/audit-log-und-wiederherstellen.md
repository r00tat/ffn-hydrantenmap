# Audit-Log und Wiederherstellen von Elementen

Jede Änderung an einem Element des Einsatzes landet in `call/{id}/auditlog`
(Aktion, Typ, Element, Vor- und Nachher-Stand). Gelöschte Elemente lassen sich
wiederherstellen — aus der Ebenen-Ansicht, aus einem Verlauf-Snapshot oder aus
einem Audit-Log-Eintrag.

## Gelöscht wird weich

Ein Element wird nie entfernt, sondern bekommt `deleted: true`. Technisch ist
das ein Update über `useFirecallItemUpdate`. Welche Aktion im Protokoll steht,
entscheidet `auditActionForUpdate` (`src/common/auditAction.ts`) am Übergang
von `deleted`:

| vorher | nachher | Aktion |
| --- | --- | --- |
| nicht gelöscht | gelöscht | `delete` |
| gelöscht | nicht gelöscht | `restore` |
| sonst | | `update` |

Dieselbe Regel gilt für Einsätze (`Einsaetze.tsx`, `useDashboardFirecall.ts`) und
für den MCP-Server. Dort liefert ein Tool-Call nur geänderte Felder; fehlt
`deleted`, bleibt es beim bisherigen Wert.

## Vorzustand aus dem lokalen Cache

Fast kein Aufrufer von `useFirecallItemUpdate` übergibt einen Vorzustand, und
`FirecallItemBase.filteredData()` lässt `original` weg. Der Hook liest deshalb
vor dem Schreiben das Dokument aus dem lokalen Firestore-Cache
(`cachedDocData`). Der Cache antwortet auch offline und ohne Warten auf den
Server; fehlt das Dokument dort, bleibt es beim übergebenen Vorzustand.

Das Audit-Log zeigt die geänderten Felder (`changedFields`) über den beiden
Ständen an und hebt sie hervor; `updatedAt`/`updatedBy` zählen nicht.

## Warum jeder Eintrag bereinigt wird

Der Browser-Client von Firestore läuft **ohne** `ignoreUndefinedProperties`.
Ein einziges `undefined`-Feld im Vor- oder Nachher-Stand — etwa `rotation` vor
der ersten Drehung oder `original: undefined` — lässt das SDK den ganzen
Eintrag ablehnen. Weil ein Fehler beim Protokollieren bewusst nur in der
Konsole landet, fehlte so still jeder betroffene Eintrag. `useAuditLog` und
`logAuditChange` schicken deshalb alles durch `sanitizeAuditValue`: ohne
`undefined` und Funktionen, verschachtelte Arrays als JSON, Klasseninstanzen
als einfache Objekte. Der Server (Admin-SDK) ignoriert `undefined` ohnehin.

## Ebene löschen und wiederherstellen

Beim Löschen einer Ebene löscht `useFirecallItemUpdate` ihre noch sichtbaren
Elemente mit und markiert sie mit `deletedWithLayer: <ebenenId>`; jedes
bekommt einen eigenen `delete`-Eintrag. Wird die Ebene wiederhergestellt,
kommen genau diese Elemente mit zurück. Was vorher schon einzeln gelöscht war,
trägt die Markierung nicht und bleibt gelöscht.

## Die drei Wege zum Wiederherstellen

Alle laufen über `useFirecallItemRestore`, das immer `deleted: false` setzt
und `restore` protokolliert.

- **Gelöschte Elemente (Ebenen-Ansicht):** zugeklappter Abschnitt
  „Gelöschte Elemente (n)" unter den Ebenen, für Admins — globaler Admin oder
  `gruppe.manage` in der Gruppe des Einsatzes. Kein Schalter mehr: hinter dem
  Schalter war der Abschnitt nicht zu finden. Die Zahl im Kopf zeigt, ob es
  etwas zurückzuholen gibt; dafür läuft die Abfrage auf `deleted == true`,
  solange die Ansicht offen ist. Im Verlaufsmodus zeigt der Abschnitt die
  gelöschten Elemente **des Snapshots** — `useSaveHistory` sichert gelöschte
  Dokumente mit.
- **Verlauf-Snapshot:** Im Verlaufsmodus hat jede Element-Karte
  „Wiederherstellen", ebenso das Popup des Elements auf der Karte
  (`RestoreItemButton` in `FirecallItemPopup` sowie in den Popups von Fläche
  und Leitung). Der Stand aus dem Snapshot ersetzt den aktuellen
  vollständig (`merge: false`); bei einer Zeichnung ersetzen die gesicherten
  Striche die aktuellen, sonst bliebe ein Mischbild.

Zurück kommt immer der **gewählte Stand**: im Verlaufsmodus der des Snapshots
(mit `historyId`), auch bei einem Element, das im Snapshot oder seither
gelöscht ist; im aktuellen Stand der aktuelle.
- **Audit-Log:** „Vorherigen Stand wiederherstellen" an `update`- und
  `delete`-Einträgen mit Vorzustand. Hier wird **zusammengeführt**
  (`merge: true`), weil der Vorzustand oft nur die geänderten Felder enthält
  (`lat`/`lng` nach dem Verschieben). Einträge zu Einsatz, Einsatzorten,
  Kostenersatz und Kartenebenen sind keine Elemente und bieten das nicht an.

Verlauf und Audit-Log verlangen Schreibrecht am Einsatz, Nur-Lese-Gäste sehen
die Knöpfe nicht.

## Rückgängig auf der Karte

Der Knopf „Rückgängig" (`MapUndoButton`, auch Strg/Cmd+Z) nimmt die letzten
eigenen Änderungen an Elementen zurück: Anlegen (weich löschen), Ändern,
Verschieben, Drehen und Löschen. Er steht nur im Bearbeitungsmodus, fehlt also
für Nur-Lese-Gäste und im Verlauf.

| Datei | Aufgabe |
| --- | --- |
| `src/common/undoChange.ts` | Reine Logik: geänderte Felder, fremde Änderung erkennen, Rückschreibung |
| `src/hooks/undo/undoStore.ts` | Stapel je Einsatz und Benutzer |
| `src/hooks/undo/recordUndo.ts` | Aufnahme für Schreibvorgänge mit `merge` (Ziehen, Drehen, Punkte, Mehrfachauswahl) |
| `src/hooks/undo/performUndo.ts` | Prüfen, zurückschreiben, protokollieren |

**Nur im Arbeitsspeicher, höchstens 20 Schritte, kein Wiederholen.** Nach einem
Neuladen weiß niemand mehr, was „die letzte Aktion" war; für alles Ältere gibt
es die drei Wege oben.

**Warum nicht aus dem Audit-Log gespeist:** Dort laufen zwar fast alle
Schreibvorgänge durch, aber die Werte sind bereinigt (verschachtelte Arrays als
JSON) und der Vorzustand ist oft nur ein Teil des Dokuments. Zurückgeschrieben
würden damit falsche Werte. Der Stapel nimmt deshalb die Rohdaten aus dem
lokalen Cache, vor dem Schreiben gelesen. Fehlt das Dokument dort, entsteht kein
Schritt.

**Aufgenommen wird nur, was sich dazu anmeldet:** `useFirecallItemUpdate('record')`
und `useFirecallItemAdd(undefined, { undoable: true })`. Die Vorgabe ist aus,
damit ein neuer automatischer Schreibvorgang nicht versehentlich als Aktion des
Benutzers gilt. Nicht auf dem Stapel sind:

- Einsatztagebuch und Geschäftsbuch. Sie sind Dokumentation und werden bewusst
  berichtigt oder gelöscht, nicht im Vorbeigehen zurückgenommen (auch in
  `undoStore.ts` ausgeschlossen, falls ein Aufrufer sie anmeldet).
- Aufzeichnungen (GPS, Radiacode, X-am) samt der dafür angelegten Ebene.
- Der KI-Assistent: Er hat für angelegte Elemente ein eigenes Rückgängig, zwei
  Wege nähmen dasselbe doppelt zurück. Bestätigte Leitungsvorschläge zählen
  dagegen als eigene Aktion.
- Einsatz, Einsatzorte, Kostenersatz und Kartenebenen (keine Elemente) sowie
  Aktionen, die neben dem Element auch Besatzung oder Einsatzorte ändern
  (Einsatzmittel, Einteilung, Zuordnung zum Einsatzort). Nur das Element
  zurückzunehmen hinterließe einen halben Stand.
- Das Wiederherstellen selbst.

**Fremde Änderungen werden nie überschrieben.** Vor dem Zurückschreiben muss das
ganze Element noch so aussehen, wie es der Schritt hinterlassen hat, nicht nur
die Felder des Schritts: Wer seither daran gearbeitet hat, hat sich auf den
sichtbaren Stand verlassen. Sonst sagt eine Meldung Bescheid, und der Schritt
fällt weg. Dasselbe gilt für eine neue Ebene, in der inzwischen andere Elemente
liegen. Geschrieben werden nur die geänderten Felder.

**Berechnetes zählt nicht als fremd:** Straßenverlauf und Höhenprofil einer
Leitung bleiben beim Vergleich außen vor, weil sie jederzeit und auch von anderen
Geräten kommen. Berechnete Felder einer Ebene, die Wasserausbreitung und das
Datenschema einer Aufzeichnung zieht `noteDerivedWrite` in den Schritten nach
(`useFirecallItemUpdate('derived')`), und zwar nur die berechneten Felder, damit
eine fremde Änderung daneben sichtbar bleibt. Beim Zurücknehmen kommen
Straßenverlauf und Profil des alten Stands mit, sonst fehlten sie offline.

Die Wasserausbreitung rechnet unter Umständen minutenlang. `useWasserstandLauf`
schreibt deshalb nur die berechneten Felder und nicht den Stand vom Beginn des
Laufs, der ein Rückgängig oder eine fremde Änderung dazwischen überschriebe.
Wurde das Element inzwischen gelöscht oder haben sich Ort, Basishöhe, Zuschlag
oder Umkreis geändert, verwirft er das Ergebnis und sagt es im Panel.

**Ein Schritt ist eine Aktion:** Mehrfachauswahl, Ebene samt ihren Elementen,
Import und Umsortieren gehen ganz oder gar nicht zurück (`undoGroup`).

**Die Reihenfolge im Stapel ist die der Aktionen.** Ein Schritt kommt deshalb
gleich nach dem Absetzen des Schreibvorgangs auf den Stapel, nie nach einem
Warten auf den Server: Offline käme er sonst erst beim Reconnect und läge über
allem, was seither geschah. Beim Löschen einer Ebene sind ihre Elemente erst
nach einer Abfrage bekannt. Der Schritt steht sofort und trägt bis dahin
`pending`, die Elemente kommen mit `addToUndoStep` dazu. Ein Rückgängig wartet so
lange, sonst nähme es nur die halbe Löschung zurück; ein zweiter Druck während
des Wartens zählt nicht. Dasselbe gilt, solange die berechneten Felder einer
Ebene nachgezogen werden. Scheitert die Abfrage, bleibt der Schritt mit der
Ebene allein, denn mehr wurde dann nicht geschrieben.

## Wer Einträge anlegen darf

Die Firestore-Regel für `call/{id}/auditlog` lässt das Anlegen nur mit
Schreibrecht am Einsatz (`callWriteAuthorized()`) und nur unter der eigenen
E-Mail (`user`) zu; Ändern und Löschen gar nicht. Ein schreibender Gast
protokolliert seine Änderungen also wie ein Mitglied.

Der Grund ist das Wiederherstellen: „Vorherigen Stand wiederherstellen" schreibt
den Vorzustand eines Eintrags mit den Rechten dessen, der den Knopf drückt.
Dürfte ein Nur-Lese-Gast Einträge anlegen, könnte er einen Vorzustand
erfinden, den ein Bearbeiter dann ahnungslos ins Element übernimmt.

Die allgemeine Regel `match /{coll}/{rest=**}` unter `call/{doc}` nimmt
`auditlog` deshalb vom Schreiben aus. Firestore verknüpft Regeln mit ODER —
ohne den Ausschluss hätte sie Ändern, Löschen und fremde E-Mails trotz der
eigenen Regel erlaubt.

Ausnahme ist der globale Admin: Er darf Einträge unter fremdem Namen anlegen,
damit eine Einsatz-Sicherung ihr Audit-Log vollständig zurückbringt. Alle
anderen spielen beim Import nur die eigenen Einträge zurück, die übrigen
fallen weg und werden als `auditlogSkipped` gemeldet (siehe
[einsatz-backup.md](einsatz-backup.md)).

## Bekannte Lücken

Nicht protokolliert sind abgeleitete Daten (Straßen-Routing, Höhenprofil,
berechnete Felder einer Ebene), Felder am Einsatzdokument außerhalb des
Bearbeiten-Dialogs (Anhänge, Sybos-Übertrag, ASSP-Besetzung,
Snapshot-Intervall), der Import eines ganzen Einsatzes und die
Admin-Server-Actions zum Aufräumen und Zurückholen von Elementen.
