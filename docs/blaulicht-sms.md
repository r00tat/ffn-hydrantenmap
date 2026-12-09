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
gehört C auch zu A. Zwei Grenzen verhindern, dass getrennte Einsätze
zusammenwachsen:

- **Ein Freitext-Alarm ist kein Zwischenschritt.** Er schließt sich an, über
  ihn wird aber nicht weitergesucht. Ihm fehlen Ort und meist Stufe, er
  widerspricht also keinem Alarm. Am Unwettertag verbände eine
  Nachalarmierung um 14:10 sonst einen T1 um 14:00 mit einem T1 um 14:20 an
  einem Ort 5 km weiter.
- **Kein Widerspruch zu einem Alarm, der schon dazugehört.** Ein Kandidat wird
  gegen alle bisherigen Alarme auf Ort und Art geprüft, nicht nur gegen den,
  über den er gefunden wurde. Das gilt auch, wenn der Ausgangspunkt selbst ein
  Freitext-Alarm ist.

`pickPrimaryAlarm` wählt den Alarm, aus dem Name und Beschreibung kommen: den
ältesten LSZ-Text, sonst den ältesten Alarm. Datum ist immer der älteste Alarm
(`buildFirecallFromAlarms`). Die Koordinaten kommen vom Hauptalarm, sonst vom
ersten **LSZ**-Alarm mit Koordinaten. Ein Freitext-Alarm liefert sie nie als
Rückfall, aus demselben Grund wie beim Ortsvergleich.

Lieber zusammenführen als trennen: Eine falsche Zusammenführung ist im Dialog
mit einem Klick behoben (Alarm abwählen), ein zweiter Einsatz dagegen teilt
Besatzung, Tagebuch und Kostenersatz auf zwei Dokumente auf.

## API `POST /api/einsatz`

Die Route lädt die Alarmliste der Gruppe **einmal** und bestimmt daraus den
Auslöser (`alarmId` oder den neuesten bei `latest: true`).
`createFirecallFromAlarm` sucht dann Einsätze der Gruppe, die mit irgendeinem
zugehörigen Alarm verknüpft sind:

- **Treffer:** Die fehlenden IDs werden per `arrayUnion` angehängt, sonst ändert
  sich nichts am Einsatz. Antwort `created: false`, `addedAlarmIds` nennt die
  angehängten IDs. Welcher Einsatz:
  - Einer, der den auslösenden Alarm schon verknüpft, gewinnt. Sonst der
    älteste (`created`).
  - Eine ID, die schon an einem anderen Einsatz der Gruppe hängt, wird nicht
    noch einmal angehängt. Ein wiederholter Aufruf ändert damit nichts; ein
    Alarm hängt nie an zwei Einsätzen.
  - Ein alter Einsatz mit nur `blaulichtSmsAlarmId` bekommt das Array samt
    dieser ID, sonst fehlte der ursprüngliche Alarm darin.
- **Kein Treffer:** Ein neuer Einsatz mit allen zugehörigen IDs.

Das Apps Script (`docs/apps-script/blaulichtsms-einsatz.gs.js`) feuert bei
jeder Einsatz-Mail. Kommt die zweite Alarmierung erst nach dem ersten Aufruf,
hängt der zweite Aufruf sie an den bestehenden Einsatz, statt einen zweiten
anzulegen.

Kommen beide Aufrufe fast gleichzeitig (Sirene und SA, ein Wiederholversuch),
fände keiner den Einsatz des anderen. Deshalb laufen Suche und Anlegen in einer
Transaktion mit einem **Sperrdokument** je Einsatz:
`blaulichtSmsIncident/{groupId}_{Hauptalarm}` mit `firecallId`. Beide Aufrufe
bestimmen aus derselben Alarmliste denselben Hauptalarm, lesen und schreiben
also dasselbe Dokument; Firestore serialisiert sie, und der zweite sieht den
Einsatz des ersten. Eine Abfrage über die Alarm-IDs allein sperrt nichts, weil
sie den noch nicht geschriebenen Einsatz nicht findet. Ist der gesperrte
Einsatz gelöscht, entsteht ein neuer und das Sperrdokument zeigt auf ihn. Die
Sammlung schreibt nur der Server; die Firestore-Regeln lassen sie bei der
Regel für Admins.

## Einsatz-Dialog

- **Neuer Einsatz:** Der neueste Alarm wird samt der zugehörigen ausgewählt.
- **Entwurf von der Seite „Alarm SMS“:** Der gewählte Alarm wird beim Laden der
  Liste um die zugehörigen ergänzt.
- **Befüllt wird einmal:** je gewählter Gruppe bzw. einmal für den Entwurf.
  Lädt der Dialog die Alarme erneut (Netzaussetzer, neu geladene
  Gruppenliste), bleiben bearbeitete Felder stehen.
- **Einsatz gibt es schon:** Online fragt der Dialog bei jeder Änderung der
  Auswahl `getFirecallsByAlarmIds`. Gibt es einen Einsatz **der gewählten
  Gruppe**, erscheint ein Hinweis mit dem Knopf „Zu … hinzufügen“. Der hängt
  die IDs per `updateDocLocal` an, wählt den Einsatz aus und schließt den
  Dialog. Einsätze anderer Gruppen, die die Abfrage für Admins oder Gäste
  liefert, bietet der Dialog nicht an.
- Die Seite „Alarm SMS“ trägt den Einsatz danach bei **allen** verknüpften
  Alarmen ein, nicht nur beim auslösenden.
- Offline oder bei einem Fehler erscheint kein Hinweis; die Duplikat-Warnung
  beim Speichern bleibt als Rückfall.
- Beim Bearbeiten eines bestehenden Einsatzes gibt es keine Automatik.

## Was fehlt

- Bereits doppelt angelegte Einsätze zusammenlegen (Elemente, Tagebuch,
  Besatzung zweier Dokumente vereinen).
- Abgleich über Gruppen hinweg.
