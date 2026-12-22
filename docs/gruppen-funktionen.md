# Funktionen je Gruppe ein- und ausschalten

Unter `/groups/<id>/funktionen` schaltet ein Gruppen-Admin (`gruppe.manage`) oder ein globaler Admin
einzelne Funktionen für die Gruppe ab. **Ohne Konfiguration ist alles eingeschaltet.**

## Speicherung

`groups/{groupId}.disabledFeatures` enthält nur, was **abgeschaltet** ist. Damit ist eine neue Funktion überall sofort
da, und für bestehende Gruppen ist keine Migration nötig. Der Katalog mit den IDs steht in `src/common/features.ts`; die
IDs sind gespeicherte Daten und werden nicht umbenannt. Abschalten löscht nichts: Nach dem Einschalten ist alles wieder da.

## Kein Zugriffsschutz

Der Schalter räumt auf, er schützt nicht. Rechte (docs/berechtigungen.md) gelten unabhängig davon: Eine Funktion ist
nutzbar, wenn die Gruppe sie hat **und** der Benutzer sie verwenden darf. Oberfläche und Server prüfen den Schalter, die
Firestore-Regeln bewusst nicht. Sonst bräuchte jede Regel ein weiteres `get()`, und Schreibvorgänge aus der
Offline-Warteschlange würden nachträglich abgewiesen.

Ist der Stand einer Gruppe unbekannt (wird geladen, Lesefehler), gilt die Funktion als **eingeschaltet**. Im Einsatz
schadet eine fälschlich fehlende Funktion mehr als eine, die zu viel angezeigt wird.

## Welche Gruppe entscheidet

| Bereich (`FEATURE_SCOPES`) | Außerhalb eines Einsatzes | Im Einsatz |
| --- | --- | --- |
| `group` (Fahrtenbuch, Atemschutz, …) | irgendeine eigene Gruppe; die Gruppenauswahl bietet nur Gruppen mit der Funktion an | Gruppe des Einsatzes |
| `firecall` (Chat, Kostenersatz, …) | Gruppe des aktuellen Einsatzes | Gruppe des Einsatzes |
| `tool` (Schadstoff, Rettungskarten, KI) | die untersten eigenen Gruppen | Gruppe des Einsatzes |

Die *untersten* Gruppen, weil ein Mitglied einer Feuerwehr auch Mitglied des Bezirks ist: Sonst bliebe ein Werkzeug über
den Bezirk immer sichtbar. Übergeordnete Gruppen vererben ihre Schalter nicht.

Der Server ist bei den Werkzeugen großzügiger und lehnt erst ab, wenn **alle** eigenen Gruppen die Funktion abgeschaltet
haben. Diese Aufrufe nennen keinen Einsatz; bei einem Einsatz des Bezirks wäre die Seite sonst offen und die Abfrage
gesperrt. Die Schalter gelten auch für globale Admins.

## Wo geprüft wird

- **Seiten und Menü:** `src/common/featureRoutes.ts` ordnet jeder Adresse eine Funktion zu. Daraus folgen Menü,
  Schnellstart und `FeatureGate`, das statt der Seite einen Hinweis zeigt. Der Test vergleicht die Liste mit allen
  `page.tsx`: Eine neue Seite braucht dort einen Eintrag.
- **Client:** `useFirecallFeature`, `useGroupFeature` und `useRouteEnabled` (`src/hooks/useFeature.ts`).
- **Server Actions:** zusätzlicher Parameter am Guard, etwa `actionPermissionRequired(groupId, 'geraete.manage', 'geraete')`.
  Ohne passenden Guard `assertGroupFeature` aus `src/server/groups/featureCheck.ts`.
  `featureCoverage.test.ts` verlangt für jede Server-Datei eine Funktion oder einen Grund, warum sie immer an ist.
- **Assistent und MCP:** `TOOL_FEATURES` (`src/hooks/aiAssistant/toolFeatures.ts`).
- **Zeitgesteuert:** Wochenbericht, Ablaufmail und Zusagen-Widget überspringen die Gruppe. Der Fahrtenbuch-Freigabelink
  ist gesperrt, aber nicht widerrufen.

## Last

Mitglieder brauchen keine zusätzliche Abfrage, die Liste kommt mit `myGroups` und liegt damit auch im Offline-Cache.
Nur Gäste und Admins ohne Mitgliedschaft fragen einmal je Einsatz und Seitenaufruf nach. Der Server hält den Stand je
Gruppe 60 Sekunden im Speicher (`groupFeatureCache.ts`). Eine Änderung wirkt deshalb auf anderen Instanzen erst nach
bis zu einer Minute, auf anderen Geräten, sobald sie ihre Gruppen neu laden.

## Bewusste Ausnahmen

- **Laufende Atemschutztrupps:** Sind Trupps im Einsatz oder zugeteilt, bleiben die Atemschutz-Seiten mit einem Hinweis
  offen; nur neue Trupps sind gesperrt. Warnungen laufen immer weiter.
- **Offline-Warteschlange:** `planeUeberwachungWarnung`, `syncGeraetVerbrauch` und `syncGeraetZuordnung` prüfen den
  Schalter nicht. Was offline erfasst wurde, soll noch ankommen.
- **Fahrzeuge** (`/admin/fahrtenbuch`) bleiben pflegbar, weil auch Einsatzmittel und Einteilung sie verwenden. Es fehlen
  nur Freigabelink, PDF-Import, Wochenbericht und Mängel-Migration.
- **Mängelliste:** Sie enthält Mängel von Fahrzeugen und Atemschutzgeräten; eine der beiden Funktionen genügt
  (`MANGEL_FEATURES`).
- **Personal, Stammdaten und Funktionen der Besatzung** werden von mehreren Funktionen verwendet und sind immer an.
- **Berichte, Archiv und Sicherung** enthalten weiterhin alles, was erfasst wurde.
- **Zusagen-Widget:** Es zeigt ohne Einteilung nur seinen leeren Zustand.

## Neue Funktion hinzufügen

1. ID und Bereich in `FEATURE_SCOPES`, Name und Beschreibung unter `groupFeatures.features` in `messages/{de,en}.json`.
2. Adressen in `featureRoutes.ts`.
3. Parameter an den Guards der Server Actions und Eintrag in `featureCoverage.test.ts`.
