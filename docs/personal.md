# Personal

Der Personalstand einer Gruppe liegt in `groups/{groupId}/person` und wird auf
der Seite **Personal** (`/personal`,
[PersonalPage](../src/components/Personal/PersonalPage.tsx)) gepflegt.

## Eine Liste für alle

Die Sammlung stammt aus dem Fahrtenbuch — daher noch der Typname
`FahrtenbuchPerson` und die Actions in
[stammdatenActions.ts](../src/components/Fahrtenbuch/stammdatenActions.ts).
Inzwischen lesen sie drei Bereiche:

| Bereich | Wozu | Welche Personen |
| --- | --- | --- |
| Fahrtenbuch | Fahrer, Zusatzfahrer, „Gefahren bin ich" | Fahrer: aktive **Kraftfahrer** ohne Reserve; Zusatzfahrer: alle aktiven ohne Reserve |
| Bekleidung | Ausgabe an eine Person | alle (inaktive markiert) |
| Atemschutz | Namensvorschläge für Trupps und ASSP | aktive **Atemschutzträger** ohne Reserve, plus Mannschaft und Eingetipptes |
| Füllprotokoll | „Gefüllt von" | alle aktiven ohne Reserve — wer füllt, muss kein Atemschutzträger sein |
| Besatzung | Anzeigename zur BlaulichtSMS-Empfänger-ID; „Person hinzufügen" | Anzeigename: alle aktiven; Hinzufügen: aktive ohne Reserve |

Bis zur Seite „Personal" wurde die Liste an zwei Stellen gepflegt: im Reiter
„Personen" der Fahrtenbuch-Verwaltung und über „Neue Person" in der
Bekleidung. Der Reiter ist entfallen; „Neue Person" in der Bekleidung bleibt
als Abkürzung während einer Ausgabe und legt in derselben Sammlung an.

Bewusst **keine** eigene Sammlung und keine Umbenennung: Fahrten, Ausgaben und
Konten-Zuordnungen zeigen auf die Dokument-IDs, und eine Migration hätte nichts
gewonnen außer einem schöneren Namen.

## Qualifikationen

Vier optionale Felder, ausgelegt nur in
[src/common/personal.ts](../src/common/personal.ts):

- **`kraftfahrer`** fehlt → **ja**. Vor dem Feld stand jede aktive Person in der
  Fahrerauswahl; ein fehlendes Feld darf niemanden herausnehmen. Neu angelegte
  Personen bekommen `true` ausdrücklich gesetzt.
- **`atemschutztraeger`** fehlt → **nein**. Ein Vorschlag in der
  Trupp-Auswahl sagt, dass die Person unter Atemschutz gehen darf; das setzt
  Ausbildung und Untersuchung voraus und muss ausdrücklich eingetragen sein.
  Nach dem Ausrollen sind deshalb zunächst keine Personen aus dem Personalstand
  in den Atemschutz-Vorschlägen — die Atemschutzträger sind einmal in der Liste
  anzuhaken.
- **`extern`** fehlt → **nein**. Die Teilnehmerliste von BlaulichtSMS enthält
  auch Leute, die nicht Mitglied sind (Nachbarfeuerwehren, Funktionäre); der
  CSV-Import holt sie mit. Löschen geht nicht, weil die Besatzung eines
  Einsatzes sie über die BlaulichtSMS-ID findet. Deshalb ein Merkmal: Ein
  Externer ist **weder Kraftfahrer noch Atemschutzträger, gleich was in den
  beiden Feldern steht** — `isKraftfahrer` und `isAtemschutztraeger` prüfen
  `extern` mit, damit keine Auswahlliste es vergessen kann. Die gespeicherten
  Qualifikationen bleiben stehen und gelten wieder, wenn das Merkmal fällt.
  Bekleidung bekommen nur `memberPersons` (aktiv und nicht extern); `issue` und
  `reassignItems` lehnen Externe zusätzlich mit `personExtern` ab. Rücknahme und
  die Personenansicht der Bekleidung zeigen sie weiter — wer vor der
  Markierung etwas bekommen hat, muss es zurückgeben können. In der
  Personalliste sind Externe wie Inaktive ausgeblendet, bis sie eingeblendet
  werden.
- **`reserve`** fehlt → **nein**. Mitglieder im Reservestand rücken nicht mehr
  aus, bleiben aber Mitglied. Deshalb **nicht** `active: false`: Inaktiv heißt
  ausgeschieden und nimmt die Person überall heraus, auch aus der Bekleidung,
  wo Reservisten ihre Ausrüstung meist noch haben — und Ausgeschiedene wären
  nicht mehr von Reservisten zu unterscheiden. Anders als `extern` bleiben die
  Qualifikationen gültig und sichtbar (`isKraftfahrer` prüft `reserve`
  **nicht**); die Reserve wirkt nur auf die **Auswahl**: `driverPersons` und
  `atemschutzPersons` lassen Reservisten aus, ebenso `onDutyPersons` (aktiv und
  nicht in der Reserve) für die Zusatzfahrer im Fahrtenbuch, für „Gefüllt von"
  im Füllprotokoll und für „Person
  hinzufügen" in Besatzung und Einteilung — dort auch Alarm-Empfänger, die
  über BlaulichtSMS-ID oder Namen als Reservist erkennbar sind. Der Gast-Link
  des Fahrtenbuchs bekommt für Reservisten `kraftfahrer: false`. Der
  Einteilungsvorschlag teilt sie nie ein
  ([einteilung-vorschlag.md](einteilung-vorschlag.md)). Wer doch in der
  Besatzung steht, wird weiter mit Namen angezeigt. Die Übersicht zählt
  Reservisten bei den Aktiven mit, nicht aber als Kraftfahrer oder
  Atemschutzträger.

Gefiltert wird nur die **Auswahl**, nicht die Eingabe: Fahrer und
Truppmitglieder bleiben frei eintippbar (Auswärtige, Fahrer ohne
Personendatensatz), und eine frei getippte Person, die nicht Kraftfahrer ist,
wird trotzdem mit ihrer ID verknüpft. Die Merkmale sind Bedienhilfe, keine
Berechtigung.

Der Fahrtenbuch-Link für Gäste bekommt `kraftfahrer` mit
(`toShareLinkPerson`), sonst nichts weiter vom Personaleintrag.

Die Qualifikationen aus BlaulichtSMS (`KDT`, `RLF`, `TMB` …) pflegt die App
**nicht**. Am Personaleintrag steht nur `qualifikationRang` — Kürzel → Rang der
Person innerhalb dieser Qualifikation — für den Einteilungsvorschlag,
gepflegt im Reiter „Rang je Qualifikation" auf `/ausrueckeordnung`. Warum der Rang dort
liegt und BlaulichtSMS trotzdem allein über die Berechtigung entscheidet:
[einteilung-vorschlag.md](einteilung-vorschlag.md).

## Wer pflegt

Wer in der Gruppe das Recht `personal.manage` hat — Gruppen-Admin,
Gerätemeister, dazu der globale Admin; geprüft mit
`actionPermissionRequired(groupId, 'personal.manage')`, in der Oberfläche
mit `useCanAny`/`can` (siehe [berechtigungen.md](berechtigungen.md)). Das
sind dieselben wie zuvor im Personen-Reiter des Fahrtenbuchs; die Rechte
wurden mit dem Umzug nicht ausgeweitet; insbesondere ordnet ein Bekleidungswart keine Benutzerkonten zu,
denn an `userIds` hängt das Änderungsrecht an Fahrten
(`entryPermissions.ts`).

Die Seite liegt unter `/personal` und nicht unter `/admin/…`, weil
`src/app/admin/layout.tsx` jede Seite darunter in den `AdminGuard` legt, der nur
globale Admins durchlässt.

Aktiv, Kraftfahrer und Atemschutzträger lassen sich direkt in der Liste
umschalten (`setPersonFlag`). Die Action nimmt nur diese drei Felder und nur
Wahrheitswerte an — sonst ließe sich über den Feldnamen auch `userIds` setzen,
an dem die Berechtigung hängt.

## Benutzerkonten und BlaulichtSMS-ID

Beides steht am Personaleintrag und wird im Personendialog gepflegt:

- **BlaulichtSMS-ID** (`blaulichtSmsRecipientId`) — von Hand oder über den
  CSV-Import der Teilnehmerliste. **Achtung:** Die Empfänger-IDs in den Alarmen
  des Dashboards sind je Alarm neu vergeben und stimmen nicht mit dieser ID
  überein (geprüft an zwei Einsätzen vom Dezember 2026: keine einzige gemeinsame
  ID, weder untereinander noch mit dem Personalstand). Wer einen
  Alarm-Empfänger einer Person zuordnet, nimmt deshalb `findPersonForRecipient`:
  erst die ID, sonst den Namen, wenn er eindeutig ist (Reihenfolge von Vor- und
  Nachname egal).
- **Benutzerkonten** (`userIds`) — einzeln im Dialog oder für alle über
  „Bestehende Benutzer zuordnen". Die Auswahl im Dialog liefert
  `listPersonUserCandidates` mit demselben Zuschnitt wie der Vorschlag
  (Gerätemeister: Konten seiner Gruppe; Admin: alle). Gespeichert wird über
  `savePersonUserLinks`, das prüft, dass es die Konten gibt und keines schon
  einer anderen Person gehört — und nur, wenn sich die Liste geändert hat:
  sonst scheiterte ein Gerätemeister beim Ändern des Namens an einem Konto
  außerhalb seiner Gruppe, das ein Admin zugeordnet hat.

Hintergrund zur Zuordnung: [fahrtenbuch.md](fahrtenbuch.md), Abschnitt
„Personen den Benutzerkonten zuordnen".
