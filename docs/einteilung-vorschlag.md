# Einteilungsvorschlag

Der Knopf „Vorschlag" in der Fahrzeugeinteilung (`CrewDispatch`, siehe
[monitor-einbindung.md](monitor-einbindung.md), „Einteilung am Tablet") besetzt
die aktiven Fahrzeuge mit den Personen der Einteilung. Grundlage sind die
Qualifikationen aus BlaulichtSMS und die **Einteilungsregeln** der Gruppe,
gepflegt auf der Seite „Ausrückeordnung" (`/ausrueckeordnung`, eigener
Menüpunkt, Recht `personal.manage`) in den Reitern „Ausrückeordnung",
„Einteilungsregeln" und „Rang je Qualifikation". Diese waren früher Reiter von
„Personal"; dort steht jetzt nur der Personalstand. Gesucht werden sie aber,
wenn es um das Ausrücken geht, nicht beim Pflegen der Personen. Ebenfalls
dort, im Reiter „Funktionen", liegen Kürzel und Farben der Funktionen der
Besatzung (früher auf der Gruppenseite, siehe
[monitor-einbindung.md](monitor-einbindung.md), „Funktionen der Besatzung").

Code: `src/common/crewProposal/` (rein, ohne Firebase), Server Actions in
`src/app/groups/einteilungRulesActions.ts`, Oberfläche in
`src/components/Personal/einteilung/`.

## Begriffe

- **Qualifikation:** Kürzel aus BlaulichtSMS an der Person (`KDT`, `RLF`,
  `TMB`, `KOR` …). Kommt mit der Zusage in `CrewAssignment.qualifications`.
- **Funktion:** Funktion der Besatzung (Maschinist, Gruppenkommandant …), je
  Gruppe eingestellt (`groupConfig/crewFunktionen`).
- **Stufe:** eine Funktion, die der Vorschlag besetzt, samt Rangliste der
  Qualifikationen, die sie erlauben. Stufen werden in ihrer Reihenfolge besetzt.
- **Position:** Platz einer Funktion an einem Fahrzeug (z. B. 4 × ATS am RLFA).
- **Sitzplatz:** Platz bis zur Sitzzahl des Fahrzeugs, ohne eigene Funktion.

## BlaulichtSMS ist die einzige Quelle der Berechtigung

Berechtigt für eine Position ist nur, wer am **aktuellen Alarm** eine passende
Qualifikation hat — oder sie ausdrücklich in der Einsatzkarte bekommen hat
(siehe unten, „Eigene Qualifikationen"). Was BlaulichtSMS kennt, pflegt die
App nicht nach: Zwei Listen liefen sonst auseinander, und BlaulichtSMS ist die
Liste, die die Feuerwehr ohnehin aktuell hält.

Was BlaulichtSMS nicht kennt, steht in der App: die Ranglisten der Funktionen,
die Positionen je Fahrzeug und der Rang einer Person innerhalb einer
Qualifikation. Ein Eintrag in der App macht **niemanden berechtigt**, er legt
nur die Reihenfolge fest.

Die Dashboard-Schnittstelle von BlaulichtSMS hat keine Mitgliederliste. Jeder
Alarm trägt aber alle Empfänger mit ihren Qualifikationen.
`loadBlaulichtSmsQualifications` baut daraus den Katalog (Kürzel, Name, Farben)
und je Empfänger seine Qualifikationen aus dem jüngsten Alarm, in dem er
vorkommt (`buildQualificationCatalog`).

Daraus folgt eine Lücke: eine neue Qualifikation — neu in BlaulichtSMS
angelegt oder neu bei einer Person — taucht erst mit dem nächsten Alarm auf.
Deshalb lassen sich Kürzel **von Hand** eintragen und Personen einem Kürzel
hinzufügen, das sie laut Alarm noch nicht haben. Beides ist mit „noch in keinem
Alarm" markiert. Das Kürzel muss genau wie in BlaulichtSMS geschrieben sein,
sonst greift es nie.

Am Besatzungseintrag stehen die Kürzel nur, wenn sie beim Übernehmen der
Zusagen mitkamen (`qualifications`). Ältere Einträge haben keine, und ein
Alarm, der nicht mehr in der Liste des Dashboards steht, liefert keine nach.
Die Einteilung ergänzt fehlende deshalb **über den Namen** aus dem aktuellen
Stand von BlaulichtSMS (`loadCrewQualifications`, `useCrewQualifications`,
`fillMissingQualifications`): je Name die Kürzel aus dem jüngsten Alarm, in
dem die Person vorkommt. Über den Namen, weil die Empfänger-ID je Alarm neu
ist. Gespeichert wird nichts, und gespeicherte Kürzel haben Vorrang.

### Eigene Qualifikationen (nur in der Einsatzkarte)

Manche Kürzel gibt es in BlaulichtSMS für die Personen nicht, die Einteilung
braucht sie aber — etwa `TEC` für technische Einsätze. Sie stehen als Liste am
Personaleintrag (`zusatzQualifikationen`, [appQualifications.ts](../src/common/crewProposal/appQualifications.ts))
und zählen in der Einteilung **wie eine Qualifikation aus dem Alarm**: als
Kennzeichen an der Person, im Filter und im Vorschlag. Verbunden wird wie beim
Rang über die BlaulichtSMS-ID oder den eindeutigen Namen
(`findPersonForRecipient`, im ganzen Personalstand, damit ein doppelter Name
mehrdeutig bleibt). Das ist bewusst die einzige Ausnahme von „BlaulichtSMS ist
die Quelle": Für ein Kürzel, das BlaulichtSMS liefert, gibt es keinen Haken,
damit nicht zwei Stände derselben Qualifikation entstehen.

Vergeben wird im Reiter „Rang je Qualifikation": In jeder Zelle ohne Kürzel
aus dem Alarm (und außer FM, das jede Person hat) steht ein Haken. Eine
vergebene Zelle ist gestrichelt umrandet und hinterlegt, der Rang darin gilt
wie sonst. Ein Kürzel, das noch in keiner Regel und keinem Alarm steht, lässt
sich mit „Kürzel ergänzen" als Spalte anlegen. Sobald eine Person es hat,
bleibt es immer Spalte — auch wenn keine Regel es nennt — und wird in den
Ranglisten der Einteilungsregeln angeboten (`appQualificationShortForms`). Geschrieben wird mit den
Rängen in `savePersonQualificationRanks` (`personal.manage`); die Liste wird
nur ersetzt, wenn sie mitkommt.

Farbe und Name: Hat eine andere Person das Kürzel aus BlaulichtSMS, gelten
deren Farben, sonst ein neutrales Grau hinter den Kürzeln aus BlaulichtSMS.
Der **Monitor** zeigt die eigenen Kürzel nicht: Er darf den Personalstand der
Gruppe nicht lesen und bekommt mit seiner Sitzung nur die Anzeigeregeln.

### Ränge als CSV

Der Reiter „Rang je Qualifikation" exportiert und importiert seine Tabelle als
CSV ([personRanksCsv.ts](../src/common/crewProposal/personRanksCsv.ts)) — zum
Ändern in einer Tabellenkalkulation und um den Stand von prod nach dev zu
übernehmen. Spalten: `Name`, `BlaulichtSMS-ID`, `Nur Einsatzkarte`
(`zusatzQualifikationen`, mit Komma getrennt) und je Kürzel `Rang <Kürzel>`.

- **Der Import speichert nicht.** Er trägt die Unterschiede als ungespeicherte
  Änderungen in die Tabelle ein und listet sie auf; geschrieben wird erst mit
  „Ränge speichern", über denselben Weg wie von Hand.
- **Leere Zelle = Rang entfernen, fehlende Spalte = unverändert.** So lässt
  sich auch eine Datei mit nur einer Rangspalte einspielen.
- **Keine Dokument-IDs in der Datei:** Sie sind in dev und prod verschieden.
  Zugeordnet wird über die BlaulichtSMS-ID, sonst über den eindeutigen Namen
  (`findPersonForRecipient`), nur unter den Personen der Tabelle (aktiv, nicht
  Reserve, nicht extern). Wer nicht gefunden wird, steht mit Zeile in der
  Meldung; angelegt wird niemand.
- **Vorsilbe `Rang `:** Eine eigene Notizspalte wird so nie zum Kürzel.
- Die Kopfzeile ist immer deutsch, damit eine Datei unabhängig von der Sprache
  der Oberfläche passt. Gelesen werden UTF-8 und die Windows-Kodierung, in der
  Excel einfaches „CSV" speichert.
- Kürzel aus BlaulichtSMS stehen nicht in der Datei: Quelle bleibt der Alarm.

### Ausgeblendete Empfänger (Tablets)

In BlaulichtSMS stehen auch Geräte als Empfänger, etwa die Tablets in den
Fahrzeugen. Sie sind keine Personen und auch nicht im Personalstand, sagen
aber zu und landeten so in der Besatzung, der Einteilung und am Monitor.

Die Liste pflegt der Reiter „Ausgeblendet" auf `/ausrueckeordnung`
(`HiddenRecipientsTab`, Recht `personal.manage`), gespeichert als Namen in
`groupConfig/einteilung.hiddenRecipients` über `saveHiddenRecipients` — wie
die Ausrückeordnungen nur dieses Feld. Erkannt wird **am normalisierten
Namen**, weil BlaulichtSMS die Empfänger-ID je Alarm neu vergibt.

Gefiltert wird an der Quelle: `fetchBlaulichtSmsAlarms` liest die Liste mit
dem Admin-SDK und markiert passende Empfänger mit `hidden: true`
(`markHiddenRecipients`). Markiert statt entfernt, weil die Alarmübersicht
und die Alarmkarten am Einsatz alle Empfänger zeigen sollen — dort sieht man
weiterhin, ob ein Tablet alarmiert wurde. `crewMerge` übergeht markierte
Empfänger bei Zusagen, bei „weitere Person" und im Schlüssel der Zusagen;
der Testlauf zählt sie nicht als Teilnehmer.

Der Monitor liest die Besatzung ungefiltert aus Firestore. Deshalb löscht der
Abgleich (`planCrewSync` mit `collectHiddenRecipients`) aus dem Alarm
übernommene Einträge eines ausgeblendeten Empfängers, auch mit Fahrzeug. Von
Hand angelegte Einträge bleiben — die hat jemand bewusst eingetragen.

Die Markierung am Alarm reicht dafür nicht: BlaulichtSMS liefert nur aktuelle
Alarme, bei einem älteren Einsatz fehlt der Alarm, und die übernommenen
Einträge der Tablets stünden weiter in der Besatzung. Deshalb zählt zusätzlich
die **Namensliste selbst** (`collectHiddenRecipients(alarms, names)`,
`isHiddenCrewEntry`): Der Abgleich am Server für den Monitor räumt damit auch
ohne geladenen Alarm ab, und die Einteilung blendet die Einträge über die
Regeln aus, bevor jemand abgeglichen hat. Wirksam wird das beim nächsten
Abgleich — am Monitor innerhalb seines Takts.

### Wie oft die Zusagen kommen

Zusagen treffen über Minuten ein, die meisten kurz nach dem Alarm. Deshalb
lädt nach, wer die Besatzung zeigt: in den ersten **zehn Minuten nach dem
Alarm alle 10 Sekunden**, danach alle 30 (`alarmRefreshMs`, gemessen ab
`date` des Einsatzes).

- **Fahrzeugeinteilung:** lädt die Alarme im Browser nach
  (`useFirecallAlarms`) und übernimmt neue Zusagen selbst (`syncFromAlarms`).
- **Monitor:** darf als Nur-Lese-Gast nicht schreiben. Er ruft im selben Takt
  `syncMonitorCrew` mit seinem Token auf; der Server gleicht die Besatzung des
  freigegebenen Einsatzes ab (`syncMonitorCrewForToken`, `syncCrewFromAlarms`),
  und die Mannschaft kommt über den Listener des Monitors herein. Damit bleibt
  sie aktuell, auch wenn keine Einteilung offen ist.
  Einträgen ohne gespeicherte Qualifikationen (älterer Einsatz, Alarm nicht
  mehr in der Liste, Personen von Hand) schreibt der Abgleich sie dabei über
  den Namen aus dem aktuellen BlaulichtSMS-Stand der Gruppe dazu — dieselbe
  Quelle, aus der die Einteilung sie nur anzeigt (`recipientQualifications.ts`).
  Der Monitor fragt BlaulichtSMS nicht selbst und sähe sonst keine.
- **Einsatz-Dashboard:** derselbe Takt, aber nur bis drei Stunden nach der Alarmierung
  (siehe [einsatz-dashboard.md](einsatz-dashboard.md)).

Viele offene Monitore und Tablets dürfen die Abfragen bei BlaulichtSMS nicht
vervielfachen. Zwei Sperren halten sie zusammen:

- `alarmCache` am Server: höchstens ein Abruf je Gruppe in 5 Sekunden,
  gleichzeitige Aufrufer teilen sich den laufenden Abruf, Fehler werden nicht
  gemerkt. Alle Server Actions der Alarme gehen darüber, nur `/api/einsatz`
  nicht — beim Anlegen eines Einsatzes muss der gerade eingegangene Alarm
  dabei sein.
- Der Monitor-Abgleich läuft je Einsatz höchstens alle 5 Sekunden, egal wie
  viele Monitore fragen, und schreibt nur, wenn sich etwas geändert hat. Er
  liegt in einer Firestore-Transaktion, damit zwei gleichzeitige Abgleiche
  keine doppelten Einträge anlegen.

Beide Sperren leben im Speicher je Instanz von Cloud Run. Mehrere Instanzen
fragen also je einmal — eine kleine, feste Zahl statt einer je Bildschirm.
Ein Tablet, das im Browser abgleicht, ist nicht Teil der Transaktion; ein
Duplikat daraus führt der nächste Abgleich wie bisher zusammen.

Ist ein Zusagen-Widget der Gruppe angemeldet, gleicht zusätzlich eine Kette
von Cloud Tasks ab (`POST /api/widgets/zusagen-tick`, 10 s in den ersten 10
Minuten, dann 30 s, Ende nach 20 Minuten). Sie nutzt denselben Abgleich wie
der Monitor (`syncFirecallCrewFromBlaulichtSms`) samt Zwischenspeicher.

### Nachricht und Ankunftszeit der Zusage

Wer zusagt, kann in BlaulichtSMS einen Text mitschicken und angeben, in
wie vielen Minuten er da ist. Die Dashboard-API liefert beides je Empfänger:

- `participationMessage`: der freie Text.
- `estimatedArrival`: die Ankunftszeit als ISO-Zeitpunkt, von BlaulichtSMS
  schon berechnet. Das Feld fehlt in der Dokumentation des Herstellers, kommt
  aber in den echten Antworten (geprüft im Dezember 2026) und ist deshalb
  optional.

Der Abgleich speichert beides am Eintrag der Besatzung, damit der Monitor es
ohne eigene Abfrage sieht und es nach Ablauf des Alarms bleibt. Einteilung und
Monitor zeigen die Ankunft rechts neben dem Namen („an ~14:47"), den Text
darunter (`CrewResponse.tsx`). Angezeigt wird die Uhrzeit, nicht „in 5
Minuten": Das wäre kurz darauf falsch.

- Hat eine Person auf mehrere Alarme geantwortet, zählt die Antwort aus dem
  neuesten Alarm, Text und Zeit immer als Paar.
- Eine geänderte oder nachgereichte Antwort löst einen neuen Abgleich aus
  (`confirmedRecipientsKey`), eine zurückgenommene wird am Eintrag geleert.
- Texte von Personen, die absagen, erscheinen nicht: Sie stehen nicht in der
  Besatzung.

## Zwei Ränge und eine Reihenfolge

1. **Rang der Qualifikation** in der Rangliste einer Stufe oder Position:
   welche Qualifikation bevorzugt wird. Beispiel Einsatzleiter: `KDT` 1,
   `KDTSTV` 2, `ZKDT` 3. Gleicher Rang heißt gleichwertig.
2. **Rang der Person innerhalb einer Qualifikation** (`qualifikationRang` am
   Personaleintrag): wer unter allen mit demselben Kürzel bevorzugt wird. Er
   gilt überall, wo das Kürzel zählt.
3. **Reihenfolge der Stufen:** in welcher Reihenfolge die Funktionen besetzt
   werden (z. B. EL, MA, GK, ATS). Sie ist strikt — eine spätere Stufe kann eine
   frühere nicht verdrängen.

In der Verwaltung gibt es für den Rang der Qualifikation **kein Zahlenfeld**:
Die Reihenfolge der Liste ist der Rang (oben = 1), verschoben wird per Drag &
Drop am Griff, und „gleichwertig wie darüber" fasst Einträge zu einem Rang
zusammen. Gespeichert werden weiter Zahlen, dicht vergeben (1, 2, 2, 3 …;
`toRankRows`/`fromRankRows`). Auch beim Lesen wird jede Liste so durchnummeriert
(`sanitizeRankList`): Einträge ohne Rang aus der Zeit vor dieser Bedienung
zeigte der Editor als „1.", der Vorschlag rechnete mit der Vorgabe — der Testlauf hat
das sichtbar gemacht. Ein Zahlenfeld neben Pfeilen zum Sortieren hatte
zwei Bedienungen für dieselbe Sache, von denen nur eine wirkte.

Den Rang der Person pflegt die Verwaltung dagegen **als Tabelle** wie die
Personalliste, im eigenen Reiter „Rang je Qualifikation" (die Tabelle ist breit
und teilt mit den Ranglisten nur die Kürzel): eine Zeile je Person (ausrückend, ohne Reserve und Externe),
eine Spalte je Kürzel aus den Regeln, auf Wunsch alle Kürzel. Leer heißt 50,
eintragen lassen sich 1–100.
Farbig hinterlegt ist eine Zelle, wenn die Person das Kürzel laut BlaulichtSMS
hat; eintragen lässt sich ein Rang in jede Zelle, etwa nach einer Ausbildung,
die erst der nächste Alarm zeigt. Vorgabe ist „Nur mit Qualifikation" — wer
weder ein Kürzel im Alarm noch einen Rang hat, steht nur über die Suche oder
mit ausgeschaltetem Schalter in der Liste. Eine Liste je Qualifikation mit
„Person hinzufügen" zeigte immer nur ein Kürzel und versteckte, wer schon
welche Ränge hat.

Die Zeilen stehen **nach Nachnamen** wie auf den anderen Seiten. Die Namen im
Personalstand sind gemischt (aus BlaulichtSMS „Nachname Vorname", von Hand
meist „Vorname Nachname"); ist die Person einem BlaulichtSMS-Empfänger
zugeordnet, zählt dessen Name, sonst wandert das letzte Wort nach vorne
(`lastNameKey`). Ein Klick auf eine Qualifikation im Kopf **sortiert nach
ihrem Rang** — eingetragene Ränge zuerst, wer sie laut Alarm ohne Rang hat, mit
der Vorgabe, wer sie gar nicht hat, am Ende —, ein zweiter Klick wieder nach
Namen. Sortiert wird nach dem gespeicherten Rang, nicht dem gerade getippten,
damit die Zeile beim Schreiben nicht wegspringt. Die Tabelle hat keinen
eigenen Scrollbereich (`overflow: visible`), sie scrollt mit der Seite — auch
seitwärts, wenn sie breiter ist. Kopfzeile und Namensspalte bleiben dabei
stehen, weil sie am scrollenden Bereich der Seite kleben. Mit fester Höhe
(70vh) scrollte außen die Seite und innen die Tabelle.

Der Rang hängt an der Qualifikation und nicht an der Person, weil die
Rangfolge fachlich so gedacht ist: „Einsatzleiter ist zuerst der Kommandant,
dann der Stellvertreter, dann die Zugskommandanten". Der Personenrang kam
dazu, um unter Gleichen zu entscheiden (welcher der RLF-Maschinisten zuerst).

Fehlt ein Rang, gilt `DEFAULT_QUALIFICATION_RANK` = 50, eintragen lassen sich
1–100 (`MAX_QUALIFICATION_RANK`). Ein fester Wert statt „ans Ende der Liste",
damit das Ergebnis nicht von der Länge der Liste abhängt. Früher war die
Vorgabe 99 und zugleich das Maximum — dann ließ sich niemand **hinter** die
Personen ohne Rang setzen, etwa wer die Qualifikation hat, aber nur im Notfall
fahren soll. Deshalb liegt die Vorgabe jetzt in der Mitte: 1–49 vor, 51–100
hinter allen ohne Rang. Nicht über 100, weil in den Kosten (unten) der ganze
Personenrang unter einem Schritt im Rang der Qualifikation bleiben muss
(100 × 1000 ≤ 100000). Gespeicherte Ränge zwischen 51 und 99 aus der Zeit
mit Vorgabe 99 standen vor allen ohne Rang und stehen jetzt dahinter. Die Person der Einteilung und
der Alarm-Empfänger werden über `findPersonForRecipient` mit dem
Personaleintrag verbunden — erst über die BlaulichtSMS-ID, sonst über den
eindeutigen Namen, weil die Empfänger-IDs der Alarme je Alarm neu sind
([personal.md](personal.md)). Ohne Verbindung (Name doppelt oder anders
geschrieben) gilt überall der Personenrang der Vorgabe (50).

## Regeln

Ablage `groups/{groupId}/groupConfig/einteilung`, lesen Mitglieder der Gruppe,
schreiben nur `saveEinteilungRules` mit `personal.manage`. Die Ränge der
Personen schreibt `savePersonQualificationRanks` (ebenfalls `personal.manage`)
an `groups/{groupId}/person/{id}`. Beides wird bereinigt gespeichert
(`sanitizeEinteilungRules`, `sanitizePersonRanks`).

- **Stufe:** Funktion, Rangliste, optional „einmal je Einsatz" mit einer
  Vorzugsliste von Fahrzeugen, optional „ersetzt" mit einer oder mehreren
  Funktionen in Vorrangreihenfolge.
- **Fahrzeug:** Positionen (Funktion, Anzahl, optional eigene Rangliste),
  Sitzzahl, optional die Mindestbesatzung (`minCrew`, siehe „Zu wenig
  Personal“) und eine Rangliste für die übrigen Sitzplätze.

Eine Position zählt nur, wenn ihre Funktion eine Stufe ist — sonst wüsste der
Vorschlag nicht, wann sie dran ist. Am Fahrzeug ist trotzdem **jede** Funktion
wählbar: Fehlt die Stufe, hängt die Verwaltung sie hinten an (etwa
Maschinist, wenn nur EL und GK angelegt sind), und eine Position mit eigener
Rangliste (MA mit `TMB` an der TMB, MA mit `TLF` am TLF) braucht an der Stufe
keine. Wer eine Stufe entfernt, entfernt ihre Positionen mit.

Die Fahrzeuge sind eine **Liste mit `vehicleName`** und keine Map, weil Namen
wie „RLFA 3000/100" als Feldname in Firestore ungeeignet sind. Schlüssel ist der
Name aus dem Fahrzeugkatalog. Anhänger und Aufbauten fehlen in der Auswahl; die
Art steht im Katalog (Kostenersatz → Fahrzeuge), ohne Pflege gilt der Name
([einsatzmittel-staerke.md](einsatzmittel-staerke.md)).

Die **Sitzzahl** steht in den Regeln, weil in der Einteilung aktivierte
Fahrzeuge keine Besatzung tragen. Ohne Angabe gilt die Stärke am
Fahrzeugeintrag ([einsatzmittel-staerke.md](einsatzmittel-staerke.md)); ist
auch die unbekannt, wird das Fahrzeug nicht aufgefüllt.

**Einmal je Einsatz** (Einsatzleiter): Es gibt nur eine Position. Sie liegt
auf dem ersten aktiven Fahrzeug der Vorzugsliste, sonst auf dem ersten
Fahrzeug der gewählten Ausrückeordnung (ohne Ausrückeordnung auf dem ersten
aktiven). Normalerweise fährt der EL im KDTF; rückt das nicht aus — typisch
überörtlich —, wandert die Position auf das führende Fahrzeug, statt offen zu
bleiben.

**Ersetzt** (EL ersetzt ZK, sonst GK): Auf dem Fahrzeug mit dem
Einsatzleiter entfällt die **erste noch offene** Funktion der Liste, und nur
diese eine. Im KDTF ist das der GK; überörtlich, wenn der EL auf einem
anderen Fahrzeug sitzt, übernimmt er dort den ZK, und hat das Fahrzeug
keinen ZK, den GK. Mehr als eine Funktion nimmt er nicht weg, weil ein
Fahrzeug mit ZK und GK beide braucht. Das wirkt nur auf noch offene
Positionen; deshalb muss die ersetzende Stufe vor den ersetzten stehen. Früher
war „ersetzt" ein einzelner Text; `sanitizeEinteilungRules` liest ihn als
Liste mit einem Eintrag, eine Migration braucht es nicht.

**Anforderung ohne Funktion** (Technik): Manche Plätze verlangen eine
Erfahrung, aber keine Funktion — etwa bei technischen Einsätzen ab T2 zwei
Personen mit `TEC` am RLF. Eine Anforderung ist eine Stufe mit eigener ID
(`anforderung:…`, `REQUIREMENT_PREFIX`) und einem Namen (`requirement`) statt
einer Funktion der Besatzung; am Fahrzeug wird sie wie eine Funktion als
Position gewählt, mit Anzahl. Der Vorschlag besetzt ihre Plätze mit Personen,
die ein Kürzel der Rangliste haben, setzt sie aber als **FM** aufs Fahrzeug:
An der Person steht keine Funktion. Wer schon auf dem Fahrzeug sitzt — von
Hand eingeteilt oder in einer früheren Stufe desselben Vorschlags, auch als
MA oder GK — und ein Kürzel hat, deckt einen Platz (je Person einer). Sonst
setzte jeder weitere Druck noch einmal zwei dazu. Deshalb gehört die
Anforderung **hinter** die Funktionsstufen. Mit „Nur bei Ausrückeordnung"
gilt sie nur für die gewählten Ordnungen; „ab T2" braucht dafür eine eigene
Ausrückeordnung für T2/T3. Weder „einmal je Einsatz" noch „ersetzt" gibt es
für Anforderungen. Für die Anzeige (Ablauf, Testlauf, offene Plätze,
Positionsauswahl) liefert `requirementFunktionen` sie als Funktionen mit
ihrem Namen.

**Rangliste der übrigen Sitzplätze** (TMB): Die Hubrettung braucht einen
Maschinisten mit `TMB` (Position MA mit eigener Rangliste) und darüber hinaus
nur Leute mit `TMB` oder `KOR` — `KOR` ist Korbfahrer ohne C-Schein. Eine
eigene Funktion „Korbfahrer" braucht es dafür nicht.

## Algorithmus

`proposeCrew` arbeitet in zwei Modi.

**Positionen.** Die Stufen werden der Reihe nach besetzt. Je Stufe werden alle
offenen Positionen dieser Funktion gleichzeitig mit den freien, berechtigten
Personen zugeordnet — exakt, mit der ungarischen Methode (`hungarian.ts`).
Gierig Position für Position wäre einfacher, nähme aber dem zweiten Fahrzeug
den einzigen passenden Maschinisten weg, nur weil das erste Fahrzeug zuerst
dran war.

Kosten je Paar (Person, Position):

```text
Rang der Qualifikation × 100000 + Rang der Person × 1000 + Knappheit
```

Die Stufen der Kosten bilden die Prioritäten ab: zuerst möglichst viele
Positionen besetzen (eine leere Position kostet 10⁸), dann die bessere
Qualifikation, dann die bevorzugte Person, zuletzt die Knappheit. Die
**Knappheit** (0–999) misst, wie dringend eine Person in späteren Stufen
gebraucht wird: Summe über offene spätere Positionen, für die sie berechtigt
ist, von 1 / Anzahl der dort Berechtigten. So wird bei Gleichstand nicht der
einzige freie GK zum Maschinisten.

**Rang für die Sitzplätze (FM):** Die Sitzplätze ohne Anforderung füllt der
zweite Druck in der Reihenfolge des Personenrangs unter dem Schlüssel `FM`
(`SEAT_RANK_KEY`, abgelegt wie ein Kürzel in `qualifikationRang`): kleiner
zuerst, ohne Rang 50. Weil die Fahrzeuge vorne in der Ausrückeordnung zuerst
gefüllt werden, kommen so erfahrene FM ins erste Fahrzeug. Bei gleichem Rang —
ohne Pflege also bei allen — kommt zuerst, wer die meisten Funktionen **dieses**
Fahrzeugs übernehmen könnte (am RLFA etwa GK, MA mit `RLF`, ATS), dann, wer
überhaupt mehr Funktionen aus den Regeln kann, und erst dann der Zufall. Sonst
saßen auf dem ersten Fahrzeug Leute ohne Qualifikation, während Atemschutzträger
im MTFA landeten. Kürzel ohne Funktion in den Regeln (`BOT`) zählen dabei nicht.
Ein eigener Schlüssel
statt eines Kürzels aus BlaulichtSMS, weil jede Person FM sein kann; in der
Tabelle „Rang je Qualifikation" ist die Spalte FM deshalb immer da und vorne,
mit Vorgabe 50 für alle, zählt aber nicht als „laut Alarm" (sonst stünden mit
„Nur mit Qualifikation" alle in der Liste). Sitzplätze mit Anforderung (TMB)
rechnen weiter über ihre Rangliste.

Der **Ablauf** steht auch in der Einteilung: Der Info-Knopf links neben
„Vorschlag" bzw. „Fahrzeuge auffüllen" zeigt ihn als Dialog (`RulesFlow`), die
Farben der Kürzel aus den Qualifikationen der Mannschaft.

**Gleichstand per Zufall:** Bleibt danach noch Gleichstand — gleicher Rang der
Qualifikation und der Person, gleiche Knappheit —, entscheidet die
Reihenfolge, in der die Personen in die Zuordnung gehen (`solveAssignment`
nimmt dann die erste). Früher war das der Name, also kamen bei jedem Einsatz
dieselben zum Zug. Der Knopf „Vorschlag" mischt die Reihenfolge deshalb
(`random` in `proposeCrew`, Fisher-Yates); wer bevorzugt werden soll, bekommt
einen Personenrang. Ohne `random` bleibt es beim Namen: Der Testlauf soll bei
jedem Neuzeichnen dasselbe zeigen.

Reservisten (`reserve` am Personaleintrag, [personal.md](personal.md)) teilt
der Vorschlag nie ein; wer schon auf einem Fahrzeug steht, bleibt dort und
belegt seinen Platz.

Bereits Eingeteilte **bleiben**, wo sie sind, und belegen ihre Position. Der
Vorschlag ergänzt, er räumt nicht um — am Tablet wird oft schon von Hand
eingeteilt, bevor jemand den Knopf drückt.

**Ausnahme FM:** Wer nur als FM auf einem Fahrzeug sitzt, übernimmt dort eine
offene Funktion (GK, MA, ATS …), wenn er die Qualifikation dafür hat. Das
Fahrzeug wechselt er nie, und wer schon eine andere Funktion hat, behält sie.
Die Person an Bord kommt vor Personen ohne Fahrzeug, auch mit schlechterem
Rang: Jemand hat sie bewusst dorthin gesetzt, und sie braucht keinen weiteren
Platz — ein volles KDTF bliebe sonst ohne Maschinist. Nur beim Einsatzleiter
(„einmal je Einsatz") entscheidet allein der Rang, sonst würde EL, wer zufällig
schon im KDTF sitzt.

**Sitzplätze.** Hat ein Druck keine Funktion mehr besetzt, füllt der nächste
die Sitzplätze mit Feuerwehrmännern auf: zuerst die Plätze mit Anforderung
(TMB), dann die übrigen, jeweils auf das Fahrzeug mit den meisten freien
Plätzen. Getrennte Drücke, weil die Funktionen das Wichtige sind und die
Verteilung der übrigen Mannschaft oft vor Ort entschieden wird.

Gleiche Eingabe, gleiches Ergebnis: Personen gehen nach Name, Positionen nach
Fahrzeugreihenfolge in die Matrix.

### Ausrückeordnung

Welche Fahrzeuge ausrücken, hängt an der Alarmstufe und daran, ob der Einsatz
im eigenen Ort liegt. `dispatchOrders` in den Regeln ist deshalb eine **Liste
von Regeln** (`src/common/crewProposal/dispatchOrder.ts`), je Regel ein Name,
die Alarmstufen (`B1`–`B4`, `T1`–`T3`, `G1`–`G3`, `BMA`, `BOOT`; leer: jede),
„überörtlich" (ja, nein oder egal) und die Fahrzeuge in der Reihenfolge, in der
sie besetzt werden. Gepflegt im Reiter „Ausrückeordnung" auf
`/ausrueckeordnung`; gespeichert wird dort nur dieses Feld
(`saveDispatchOrders`, mit `merge`), und `saveEinteilungRules` schreibt
umgekehrt nur Stufen und Fahrzeuge. So überschreibt keiner der beiden Reiter,
was im anderen gerade gespeichert wurde.

**Welche Regel gilt** (`selectDispatchOrder`): Unter den passenden die
genaueste — eine Stufe zählt mehr als der Merker „überörtlich", bei
Gleichstand die obere. Eine Regel ohne Stufe und mit „egal" ist damit der
Standard. Bewusst keine feste Priorität von Hand: Wer „B3" und „überörtlich"
anlegt, meint fast immer, dass die B3-Regel bei einem B3 gilt.

**Alarmstufe und überörtlich** liest `dispatchContext` aus dem LSZ-Text des
Hauptalarms (`pickPrimaryAlarm`), sonst aus Beschreibung oder Name des
Einsatzes, dazu aus den Koordinaten des Alarms bzw. des Einsatzes. Die Stufe
wie bei `extractAlarmLevel`. Für „überörtlich" gilt der Reihe nach:

1. **Alarmtext:** Steht die alarmierte Feuerwehr (erstes Segment) in einem
   Segment nach der Stufe, ist der Einsatz örtlich. An welcher Stelle der Ort
   steht, ist nicht fest — `…/B1/Neusiedl am See/Deggendorfstraße/…` und
   `…/B1/Mistkübelbrand/Seestraße/Neusiedl am See/…` kommen beide vor. Fehlt
   der Ort, heißt das nicht „überörtlich": Ein BMA-Alarm nennt oft nur Objekt
   und Straße (`…/SA1/BMA/Hotel …/Seestraße …`). Eine frühere Fassung prüfte
   fest das fünfte Segment und hielt solche Alarme für überörtlich.
2. **Einsatzgebiet** (`src/common/crewProposal/serviceArea.ts`): Mit
   Koordinaten entscheidet das Polygon `einsatzgebiet.polygon` am
   Gruppendokument, ohne Polygon der Umkreis `einsatzgebiet.radiusM` um den
   Standort der Gruppe (Vorgabe 4 km). Gepflegt unter
   `/groups/<id>/standort` (`saveGroupServiceArea`, `gruppe.manage`), dort
   auch Name der eigenen Feuerwehr und Standort, die früher in der
   Fahrtenbuch-Verwaltung lagen. Die Punkte liegen als `{lat, lng}`-Objekte,
   weil Firestore keine Arrays in Arrays kennt.
   Zeichnen im Kartendialog (`ServiceAreaMapDialog`): Klick auf die Karte
   hängt einen Punkt an, Klick auf eine Kante setzt ihn in die nächste Kante
   ein (`insertOnNearestEdge`), Klick auf einen Punkt entfernt ihn,
   „Rückgängig" nimmt jede Änderung zurück. Als Vorlage dient die
   Gemeindegrenze aus OpenStreetMap (`findMunicipalityBoundaries`, Nominatim
   mit `polygon_geojson` und `polygon_threshold` ≈ 20 m, über den Server
   wegen des eigenen User-Agents). Ein „Ortsgebiet" im Sinn der
   Straßenverkehrsordnung gibt es in OSM nicht als Fläche; die Gemeinde
   umfasst auch Felder und Seefläche, was für die Frage „eigener Einsatz?"
   eher passt. Bei einem Multipolygon gilt der größte Teil, Löcher fallen
   weg, mehr als 400 Punkte werden ausgedünnt (`MAX_POLYGON_POINTS`).
   „Gebiet speichern" im Kartendialog speichert sofort samt Umkreis. Vorher
   übernahm er nur in den Entwurf, und wer den zweiten Knopf übersah, hatte
   kein Gebiet — der Einsatz zählte dann still nach dem Umkreis.
3. **Ohne Ortsangabe und Koordinaten** örtlich.

Woher die Entscheidung kommt (`basis`: Alarmtext, Einsatzgebiet, Umkreis,
keine Angabe, von Hand), zeigt die Leiste neben dem Schalter — sonst ist
nicht nachzuvollziehen, warum eine Regel gewählt wurde. Beides lässt sich
in der Einteilung umschalten — der Merker schaltet die Regel mit, die Auswahl
der Regel ist zusätzlich frei. Die Wahl bleibt nur auf dem Gerät und nur bis
zum Neuladen; als Wahl gespeichert wird sie nicht, weil sie nur den nächsten
Vorschlag lenkt.

Am Einsatz steht trotzdem, **welche** Regel gilt (`dispatchOrder`: Name und
Fahrzeuge in ihrer Reihenfolge, `usePersistDispatchOrder`). Der Monitor zeigt
die Fahrzeuge danach, darf als Nur-Lese-Gast aber `groupConfig` nicht lesen
und kann die Regel also nicht selbst bestimmen. Geschrieben wird, sobald die
Einteilung die Regel bestimmt hat (Regeln und Alarm geladen) und wenn sie sich
dort ändert — nicht schon, weil am Einsatz eine andere steht. Sonst schrieben
sich zwei Tablets mit verschiedener Wahl gegenseitig um; so gilt die letzte
Änderung.

**In der Einteilung** zeigt eine Leiste (`DispatchOrderBar`) die gewählte
Regel. Der Vorschlag rechnet mit der Reihenfolge der Regel
(`withDispatchOrder` setzt sie als `vehicleOrder`, das nur Eingabe des
Algorithmus ist und nicht gespeichert wird). Fahrzeuge, die nicht in der Regel
stehen, aber aktiv sind, kommen gleichrangig danach; ohne Regel sind alle
gleichrangig. Angezeigt werden die Fahrzeuge in derselben Reihenfolge
(`sortByDispatchOrder`): die der Regel vorne in ihrer Reihenfolge, der Rest
in der bisherigen dahinter.

**Fahrzeuge laut Ausrückeordnung:** Beim Öffnen der Einteilung wird **kein**
Fahrzeug von selbst aktiviert. Früher rückte die Seite beim ersten Öffnen
eines Einsatzes ohne aktives Fahrzeug die Regel selbst aus (einmal je Gerät,
mit Merker im localStorage); das ist entfallen, weil die Fahrzeuge erst
aktiv sein sollen, wenn jemand am Tablet es so will — sonst stehen sie
schon im Einsatz, bevor feststeht, was tatsächlich ausrückt. Stattdessen gibt
es zwei Wege, beide nur mit Schreibrecht:

- Der Knopf **„Fahrzeuge laut Ausrückeordnung zuweisen"** über der
  Fahrzeugspalte legt die Fahrzeuge der gewählten Regel an, die im Einsatz
  noch fehlen (Tooltip: welche). Er fehlt, wenn alle schon aktiv sind.
- Der Knopf **„Vorschlag"** (`useProposeWithDispatch`) aktiviert nur die
  fehlenden Fahrzeuge der Regel, für die das Personal reicht („Zu wenig
  Personal“), und schlägt vor, sobald sie angekommen sind. Anhänger und
  Aufbauten der Regel kommen beim ersten Ausrücken mit. Hat noch niemand
  zugesagt, aktiviert er nichts. Reichen spätere Zusagen für ein weiteres
  Fahrzeug, nimmt es der nächste Druck dazu — auch eines, das jemand vorher
  herausgenommen hat; eine Automatik im Hintergrund gibt es nicht. Nimmt
  jemand vor dem Vorschlag eines der Fahrzeuge heraus, teilt er selbst ein.

Der Testlauf zeigt dasselbe: Die Schaltflächen der Fahrzeuge zeigen nur die
Auswahl — was du antippst, sonst die Fahrzeuge des vergangenen Einsatzes; bei
einem Alarm keine. Ist nichts gewählt, rechnet er mit den Fahrzeugen der Regel
und sagt das dazu, ohne sie als gewählt zu markieren: So bleibt sichtbar, was
die Ausrückeordnung von sich aus täte.

Die frühere einzelne Reihenfolge (`vehicleOrder` im Dokument) liest
`sanitizeEinteilungRules` als Regel „Standard" für alle Alarme; das nächste
Speichern im Reiter räumt das alte Feld ab.

In den Kosten der Ungarischen Methode liegt der Platz in der Ordnung **über**
dem Rang der Qualifikation (`VEHICLE_WEIGHT`): Das vordere Fahrzeug bekommt
seinen Maschinisten auch dann, wenn dort nur die zweite Wahl passt und am
hinteren die erste. Die Zahl der besetzten Positionen leidet darunter nicht:
Welche Positionen sich gemeinsam besetzen lassen, bildet ein Matroid
(Transversalmatroid), und eine gewichtete Auswahl darin hat immer die volle
Größe. Die Ersatzspalte „bleibt offen" ist deshalb teurer als jede Besetzung
auf dem letzten Fahrzeug. Bei den Sitzplätzen mit Anforderung wirkt die
Ordnung genauso, die freien Sitzplätze füllen zuerst das vordere Fahrzeug,
unter gleichrangigen das mit den meisten freien Plätzen.

„Einmal je Einsatz" (EL) behält seinen eigenen Vorzug je Stufe.

**Zusätzliche Fahrzeuge** (aktiv, aber nicht in der Ausrückeordnung) nehmen
niemanden, der einen noch offenen Sitzplatz mit Anforderung auf einem Fahrzeug
der Ordnung bekäme (`reservedForSeats`, `RESERVED_WEIGHT`). Sitzplätze kommen
erst nach allen Funktionen dran; ein zusätzliches MTFA holte sich seinen
Maschinisten deshalb ausgerechnet aus der Mannschaft der TMB. Der Personenrang
verstärkte das: Darf jede Maschinisten-Qualifikation das MTFA fahren, gewann
dort, wer an `TMB` einen guten Rang hat. Findet sich sonst niemand, fährt die
Person trotzdem. Zwischen den Fahrzeugen der Ordnung gilt das nicht: Dort geht
eine Funktion weiter vor einem Sitzplatz.

#### Zu wenig Personal

Die Stufen laufen über alle Fahrzeuge zugleich. Bei zehn Zusagen und vier
Fahrzeugen bekäme so jedes einen MA und einen GK, aber keines eine
Mannschaft. Deshalb wählt `planVehicles`
([vehiclePlan.ts](../src/common/crewProposal/vehiclePlan.ts)) vorher aus, und
`proposeCrew` sieht nur die besetzbaren Fahrzeuge (`proposeStaffedCrew`):

1. Ein Fahrzeug, auf dem schon jemand sitzt, ist immer dabei.
2. Dann der Ausrückeordnung nach: Ein Fahrzeug kommt dazu, wenn auf den
   gewählten jemand ohne Platz bliebe **und** alle zusammen für die
   Mindestbesatzung aller reichen. Die vorderen geben dafür Plätze ab, aber
   nie unter ihre Mindestbesatzung und nie jemanden, der schon eingeteilt ist.
3. Ein Probelauf prüft die Qualifikation: Hat es eine Position Maschinist,
   muss sie besetzbar sein, und mit eigener Rangliste der Sitzplätze (TMB)
   müssen genug Passende da sein. Ein fehlender GK oder ATS hält das Fahrzeug
   nicht auf, die Position bleibt offen.
4. Passt eines nicht, wird das nächste geprüft.

Beispiel mit KDTF (2 Plätze), RLFA (8, mindestens 6) und TLF (mindestens 3):
10 Zusagen ergeben 2 + 8, 11 ergeben 2 + 6 + 3, 12 ergeben 2 + 7 + 3. Bei 10
fährt das TLF nicht, obwohl das RLFA auf 6 sinken könnte: Lieber ein volles
Fahrzeug als zwei knappe, solange niemand übrig bleibt.

Die **Mindestbesatzung** steht am Fahrzeug in den Regeln (`minCrew`). Ohne
Angabe zählt die Zahl seiner Positionen in den Stufen, die bei dieser
Ausrückeordnung gelten (ohne Anforderungen), mindestens 1. Reicht es nicht
einmal für die Mindestbesatzung eines Fahrzeugs, teilt der Vorschlag niemanden
ein und nennt nur, was fehlt.

Wie viele Plätze jedes Fahrzeug bekommt, gibt `limits` an `proposeCrew`
weiter: Funktionen hören dort auf, Sitzplätze darüber füllt es erst, wenn alle
ihr Limit erreicht haben. Warum ein Fahrzeug leer bleibt („TLF: 1 Person
fehlt“, „TMB: kein Maschinist“), steht als Hinweis über der Einteilung und im
Testlauf. Das Widget rechnet gleich, aber nur mit den aktiven Fahrzeugen.

Ohne Ausrückeordnung gibt es keine Reihenfolge, dann bleibt es bei allen
aktiven Fahrzeugen.

#### Stufen nur bei bestimmten Ausrückeordnungen

Eine Stufe kann auf Ausrückeordnungen beschränkt werden
(`dispatchOrderIds` an der Stufe, im Stufen-Editor „Nur bei
Ausrückeordnung"): Atemschutz etwa nur bei Brand, bei einem technischen
Einsatz bleiben die ATS-Positionen dann nicht offen, sondern entfallen. Die
Einschränkung hängt an der Stufe, nicht an der Position je Fahrzeug — eine
Funktion wird bei einer Einsatzart für alle Fahrzeuge gleich gebraucht oder
nicht.

`withDispatchOrder` lässt Stufen weg, die bei der gewählten Ordnung nicht
gelten; mit der Stufe fallen ihre Positionen auf allen Fahrzeugen. Ohne
gewählte Ausrückeordnung — keine passt, keine angelegt — gilt jede Stufe:
Dann ist nicht bekannt, worum es geht, und eine offene ATS-Position ist
harmloser als eine fehlende. IDs gelöschter Ordnungen zählen nicht; bleibt
keine übrig, gilt die Stufe wieder immer.

Damit das Widget und andere Geräte ohne die Regeln dieselbe Wahl treffen,
legt die Einteilung die **ID** der Ordnung mit am Einsatz ab
(`firecall.dispatchOrder.id`, `usePersistDispatchOrder`). Ältere Einsätze
haben nur Name und Fahrzeuge; dort gelten alle Stufen, bis die Einteilung die
Ordnung einmal neu schreibt.

## Bedienung

Der Vorschlag wird **direkt eingetragen** (lokale Schreibwege, also auch
offline) und nicht erst als Vorschau gezeigt — am Tablet zählt jeder Tipp. Die
Snackbar bietet „Rückgängig". Es stellt nur Personen zurück, deren Stand noch
dem Vorschlag entspricht; was inzwischen jemand von Hand umgesetzt hat, bleibt.
Offene Positionen stehen in einem Hinweis über der Einteilung.

Alle Änderungen eines Drucks gehen in **einem Batch** hinaus
(`updateAssignments` in `useCrewAssignments`, über `commitBatchLocal`), ebenso
„Alle Zuordnungen löschen" und jedes Rückgängig. Einzeln geschrieben kam die
Einteilung Person für Person an, jede Änderung mit eigenem Snapshot; als Batch
erscheint sie auf einmal, am Tablet wie am Monitor.

Der Knopf heißt nach dem, was der nächste Druck tut: „Vorschlag", solange
noch Funktionen zu besetzen sind, danach „Fahrzeuge auffüllen" für die
Sitzplätze. Dafür rechnet die Einteilung den Vorschlag bei jeder Änderung
einmal trocken (`proposeCrew(...).mode`) — billig bei einer Mannschaft, und
anders als ein Merker „schon einmal gedrückt" stimmt der Name so auch nach
„Alle Zuordnungen löschen", nach Handänderungen und auf einem zweiten
Tablet. Findet sich für offene Funktionen niemand, heißt er schon beim
ersten Mal „Fahrzeuge auffüllen". Ohne aktives Fahrzeug bleibt es bei
„Vorschlag", weil er dann erst ausrückt.

Ohne Regeln ist der Knopf deaktiviert, im Nur-Lese-Modus und am Monitor fehlt
er.

Unter dem Fahrzeugnamen stehen klein GK, MA und ATS, besetzt oder blass.
Ein EL erscheint dazu, sobald er am Fahrzeug ist. Ersetzt laut Regel eine
Funktion eine andere (`replaces`, etwa EL statt GK) und ist sie am Fahrzeug,
entfällt die ersetzte, statt als fehlend zu gelten (`vehicleSummaryEntries`)
— wie im Vorschlag, der die Position dann gar nicht erst ausweist.

Blass steht eine Funktion nur, wenn das Fahrzeug sie laut Regel vorsieht
(`vehicleFunktionen`): seine Positionen, die Funktionen, die eine davon
ersetzen (EL statt GK, auch über mehrere Stufen), und die Funktionen einmal je
Einsatz, deren Vorzug das Fahrzeug nennt oder die keinen Vorzug haben. Ein SRF
oder WLF mit nur einem Maschinisten zeigt so weder GK noch ATS, das KDTFA ohne
Position nur den EL. Die Funktionsknöpfe an der Personenkarte bieten am
Fahrzeug dieselbe Auswahl an, dazu immer die gewählte Funktion, damit sie
sich mit einem zweiten Tipp zurücksetzen lässt. Eine besetzte Funktion steht
in der Übersicht immer, auch wenn sie nicht vorgesehen ist: Was von Hand
eingeteilt wurde, darf nicht verschwinden. Ein Fahrzeug ohne Regel bleibt
offen für alles und zeigt wie bisher GK, MA und ATS. Den Monitor erreicht die
Liste über `CrewDisplayRules.funktionen`, weil er die Regeln selbst nicht
lesen darf.

Daraus folgt: Wer an einem Fahrzeug eine Funktion braucht, trägt sie als
Position in die Regel ein. Ein KDTFA ohne MA-Position bietet keinen
MA-Knopf an.

Ein aktives Fahrzeug ohne Besatzung verschwindet beim Antippen sofort — es
geht nichts verloren. Hat es Besatzung, fragt die Einteilung nach; die
Mannschaft fällt dann auf „ohne Fahrzeug" zurück.

Neben den Knöpfen für die Kartengröße löscht „Alle Zuordnungen löschen" nach
einer Rückfrage alle Zuordnungen: Fahrzeug weg, Funktion zurück auf FM. Die
Fahrzeuge bleiben aktiv, damit ein neuer Vorschlag gleich wieder Platz hat.
Rückgängig wirkt wie beim Vorschlag nur auf Personen, die seither niemand
angefasst hat.

Das **Zusagen-Widget** der Android-App bietet Einteilen und Vorschlag auch vom
Startbildschirm, über dieselben Funktionen (`crewWrites.ts`, `proposeCrew`),
aber ohne Rückgängig und ohne Fahrzeuge laut Ausrückeordnung zuzuschalten
(siehe docs/startbildschirm.md, „Zusagen-Widget“).

## Ablauf und Testlauf

Neben den Regeln steht eine Seitenleiste (`EinteilungPreview`) mit zwei Teilen,
beide aus dem aktuellen, auch **ungespeicherten** Stand:

- **Ablauf:** die Stufen als Kette in ihrer Reihenfolge, je Stufe die Rangliste
  („→" sonst, „=" gleichwertig), „einmal je Einsatz" samt Vorzug, „ersetzt" und
  darunter jede Position als eigene Zeile mit Fahrzeug, Anzahl und der
  Rangliste, die dort **wirklich gilt** — die eigene am Fahrzeug oder, mit
  „(wie Stufe)" markiert, die der Stufe. Ist beides leer, steht dort rot
  „bleibt immer offen". Das war in der Praxis die unauffälligste Lücke: eine
  Stufe ohne eigene Liste, deren Fahrzeuge fast alle eine eigene haben, bis auf
  eines. Eine Stufe ohne Position an einem Fahrzeug ist als „bleibt leer"
  markiert. Am Ende die Sitzplätze des zweiten Drucks.
- **Testlauf:** `simulateProposal` rechnet die Regeln an einem der letzten
  zehn Alarme mit Zusagen (`alarms` aus `loadBlaulichtSmsQualifications`):
  alle mit „ja" stehen ohne Fahrzeug da, die gewählten Fahrzeuge sind aktiv
  (bei einem Einsatz seine Fahrzeuge, bei einem Alarm die des Einsatzes, der
  aus ihm entstand — über `blaulichtSmsAlarmIds` am Einsatz, deshalb lädt der
  Server auch Einsätze, die nur Fahrzeuge und keine Besatzung haben; zur Wahl
  stehen sie nicht. Ist keines gewählt, die der Ausrückeordnung, die zum
  Alarm passt, ohne sie die mit Regeln. Die Fahrzeuge stehen in der
  Reihenfolge der Ausrückeordnung, „überörtlich" wird wie am Tablet aus Text
  und Einsatzgebiet bestimmt). Regel und „überörtlich" lassen sich wie am Tablet umschalten. Gerechnet wird wie am Tablet, erst die Positionen,
  dann mit ihnen als fix die Sitzplätze. Je Einteilung steht der Grund
  daneben (`reason` an `ProposalAssignment`: Stufe, Kürzel, Rang der
  Qualifikation, Personenrang, Zahl der Kandidaten), dazu offene Positionen,
  was „ersetzt" weggenommen hat (`replaced`), wer ohne Platz blieb und wer als
  Reserve nicht mitgerechnet wurde. Der Testlauf läuft im Browser und schreibt
  nichts.
- **Vergangene Einsätze im Testlauf:** Neben den Alarmen, die das Dashboard
  noch liefert, stehen die letzten 20 Einsätze der Gruppe mit Einteilung zur
  Wahl (`loadFirecallSamples`, `personal.manage`). Die Personen kommen aus der
  Einteilung des Einsatzes, die Fahrzeuge aus seinen Einsatzmitteln
  (vorgewählt, soweit sie Personen aufnehmen). Die **Kürzel kommen aus dem
  aktuellen BlaulichtSMS-Stand** (`firecallToSample`, über Empfänger-ID oder
  eindeutigen Namen), weil die Frage lautet: „Wie teilten die heutigen Regeln
  die Leute von damals ein?" — und weil am Einsatz nur gespeichert ist, was
  beim Übernehmen der Zusagen galt. Wer im aktuellen Stand nicht vorkommt,
  behält die Kürzel vom Einsatz. Manuell eingetragene Personen ohne Kürzel
  zählen mit, besetzen aber nur freie Sitzplätze.

Eine Grafik-Bibliothek gibt es dafür nicht: Die Kette ist eine Liste mit
Linie, gebaut aus MUI, damit sie mit Chips und Farben der Funktionen
übereinstimmt und auf dem Tablet ohne weitere Abhängigkeit läuft.

## Was fehlt

- **Mehrere Tablets gleichzeitig:** Öffnen zwei Geräte die Einteilung eines
  neuen Einsatzes im selben Moment, können beide automatisch aktivieren, bevor
  sie das Fahrzeug des anderen sehen — dann stehen die Fahrzeuge doppelt da.
  Ein Merker am Einsatz statt im Gerät würde das verhindern, braucht aber eine
  Transaktion am Server und ist bei einem Tablet je Wache bisher nicht nötig.
- Der Katalog hängt an den Alarmen, die das Dashboard gerade liefert. Ohne
  Alarme bleibt nur die Eingabe von Hand.
