# BlaulichtSMS: mehrere Alarme zu einem Einsatz

Zum selben Einsatz kommen regelmäßig mehrere BlaulichtSMS-Alarme. Ein Einsatz
verknüpft sie in `blaulichtSmsAlarmIds`; Besatzung (`syncFromAlarms`,
`src/common/crewMerge.ts`), Sybos-Übertrag und Alarmtext lesen alle verknüpften
Alarme. Dieses Dokument beschreibt, wie zusammengehörige Alarme **erkannt**
werden — beim Anlegen über `POST /api/einsatz` und im Einsatz-Dialog.

## Woher die Doppelalarme kommen

Beobachtet in prod (August bis Dezember 2026):

- **Gleicher LSZ-Text über zwei Alarmwege.** Nur das zweite Segment
  unterscheidet sich: `…/Sirene/B3/Gebäudebrand/Weiden am See/…` und
  `…/SA6/B3/Gebäudebrand/Weiden am See/…`, rund eine Minute auseinander.
- **Nachalarmierung von Hand als Freitext**, etwa wenn bei der LSZ etwas
  schiefging: `G2 Chlorgas Austritt Martins Therme` neben dem LSZ-Text.
- **Nachalarmierungen mit anderem Zusatztext** (bis zu drei Alarme bei einem
  G3).

Zwei **verschiedene** Einsätze lagen in diesem Zeitraum nie näher als rund
1,5 Stunden beieinander.

## Warum das Zeitfenster entscheidet und nicht der Text

Der LSZ-Text ist durch `/` getrennt: `<Feuerwehr>/<Alarmweg>/<Stufe>/…`.
Hinter der Stufe ist der Aufbau **nicht fest** — Stichwort oder Objekt fehlen
manchmal, die übrigen Segmente rutschen dann nach vorne:

```text
Neusiedl am See/SA1/B1/Neusiedl am See/Hauptplatz/23/Rauchentwicklung Kachelofen/+Polizei
Neusiedl am See/SA2/T1/Fahrzeugbergung/DM Parkplatz/Neusiedl am See/Altenburgerstraße/20/…
Neusiedl am See/SA2/T1/VKU Fahrzeugbergung/Neusiedl am See/Wiener Straße/76/…
```

Ein Vergleich nach Segmentposition (Stichwort mit Stichwort, Straße mit Straße)
trägt deshalb nicht, und ein Freitext hat gar keine Segmente. Die Regel stützt
sich daher auf das **Zeitfenster** und nutzt den Text nur, um einen
**Widerspruch** zu erkennen.

## Die Regel (`src/common/alarmMatch.ts`)

`isSameIncident(a, b)`: Zwei Alarme gehören zusammen, wenn sie höchstens
**15 Minuten** auseinanderliegen und kein Gegenbeleg vorliegt:

- **Ort:** Beide Texte sind LSZ-Texte (mindestens 5 Segmente), beide haben
  Koordinaten, und diese liegen mehr als **1 km** auseinander. Nur bei zwei
  LSZ-Texten, weil ein von Hand geschriebener Alarm die Koordinaten des
  Verfassers oder des Feuerwehrhauses tragen kann — die Therme beim G2 liegt
  16 km vom Feuerwehrhaus entfernt.
- **Art:** Beide Texte nennen eine Alarmstufe verschiedener Art (Brand:
  `B1`–`B4`, `BMA`; Technik: `T1`–`T3`, `BOOT`; Schadstoff: `G1`–`G3`) **und**
  sie teilen kein Ortswort. Ortswörter sind die Wörter des Texts ohne
  Feuerwehrname (erstes Segment), Alarmweg, Stufe, Zahlen und Füllwörter wie
  „Polizei“ oder „Straße“.

Eine Stufenerhöhung derselben Art (B2 → B3, BMA → B2) und ein Text ohne Stufe
widersprechen nie.

`findRelatedAlarms` bildet die transitive Hülle: Gehört C zu B und B zu A,
gehört C auch zu A. `pickPrimaryAlarm` wählt den Alarm, aus dem Name und
Beschreibung kommen: den ältesten LSZ-Text, sonst den ältesten Alarm. Datum ist
immer der älteste Alarm (`buildFirecallFromAlarms`).

Lieber zusammenführen als trennen: Eine falsche Zusammenführung ist im Dialog
mit einem Klick behoben (Alarm abwählen), ein zweiter Einsatz dagegen teilt
Besatzung, Tagebuch und Kostenersatz auf zwei Dokumente auf.

## API `POST /api/einsatz`

Die Route lädt die Alarmliste der Gruppe **einmal** und bestimmt daraus den
Auslöser (`alarmId` oder den neuesten bei `latest: true`).
`createFirecallFromAlarm` sucht dann Einsätze der Gruppe, die mit irgendeinem
zugehörigen Alarm verknüpft sind:

- **Treffer:** Die fehlenden IDs werden per `arrayUnion` angehängt, sonst ändert
  sich nichts am Einsatz. Bei mehreren Treffern der älteste (`created`).
  Antwort `created: false`, `addedAlarmIds` nennt die angehängten IDs.
- **Kein Treffer:** Ein neuer Einsatz mit allen zugehörigen IDs.

Das Apps Script (`docs/apps-script/blaulichtsms-einsatz.gs.js`) feuert bei
jeder Einsatz-Mail. Kommt die zweite Alarmierung erst nach dem ersten Aufruf,
hängt der zweite Aufruf sie an den bestehenden Einsatz, statt einen zweiten
anzulegen. Eine Transaktion gibt es nicht: Das Script läuft im Minutentakt
nacheinander, und ein doch doppelt angelegter Einsatz zieht beim nächsten
Aufruf die IDs an den älteren.

## Einsatz-Dialog

- **Neuer Einsatz:** Der neueste Alarm wird samt der zugehörigen ausgewählt.
- **Entwurf von der Seite „Alarm SMS“:** Der gewählte Alarm wird beim Laden der
  Liste um die zugehörigen ergänzt.
- **Einsatz gibt es schon:** Online fragt der Dialog bei jeder Änderung der
  Auswahl `getFirecallsByAlarmIds`. Gibt es einen Einsatz, erscheint ein
  Hinweis mit dem Knopf „Zu … hinzufügen“. Der hängt die IDs per
  `updateDocLocal` an, wählt den Einsatz aus und schließt den Dialog.
- Offline oder bei einem Fehler erscheint kein Hinweis; die Duplikat-Warnung
  beim Speichern bleibt als Rückfall.
- Beim Bearbeiten eines bestehenden Einsatzes gibt es keine Automatik.

## Was fehlt

- Bereits doppelt angelegte Einsätze zusammenlegen (Elemente, Tagebuch,
  Besatzung zweier Dokumente vereinen).
- Abgleich über Gruppen hinweg.
