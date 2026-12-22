import type { ServiceArea } from '../../common/crewProposal/serviceArea';
import type { GeoPositionObject } from '../../common/geo';
import { NON_TENANT_GROUP_IDS } from '../../common/tenantGroups';
import { ApiException } from '../api/errors';

export interface Group {
  id?: string;
  name: string;
  description?: string;
  /**
   * Feuerwehrhaus der Gruppe — Startpunkt für die Berechnung der
   * Einsatzkilometer im Fahrtenbuch. `null` bedeutet: bewusst zurückgesetzt
   * (ein zuvor gepflegter Standort wurde explizit geleert) — zu
   * unterscheiden von `undefined`/fehlendem Feld, wenn nie einer gepflegt
   * wurde. Geschrieben wird ein expliziter `null`-Wert statt das Feld mit
   * `FieldValue.delete()` zu entfernen, weil das ein `merge: true`-Schreiben
   * übersteht und „nie gesetzt“ von „bewusst geleert“ unterscheidbar macht.
   */
  standort?: GeoPositionObject | null;
  /**
   * Einsatzgebiet: Polygon und Umkreis um den Standort. Entscheidet in der
   * Ausrückeordnung, ob ein Alarm überörtlich ist
   * (docs/einteilung-vorschlag.md). `null` = bewusst zurückgesetzt.
   */
  einsatzgebiet?: ServiceArea | null;
  /**
   * Name der eigenen Feuerwehr, z.B. „Neusiedl am See" — bewusst getrennt von
   * `name`. Der Gruppenname ist ein Verwaltungsbegriff („FF Neusiedl am See",
   * „Neusiedl"), die `feuerwehr`-Felder der Atemschutz-Stammdaten tragen die
   * Schreibweise des Sybos-Exports. Ein Vergleich über `name` ginge still
   * schief und markierte jede eigene Füllung als zu verrechnen.
   */
  feuerwehrName?: string;
  /**
   * Elterngruppe in der Hierarchie (etwa Abschnitt über Feuerwehr). Wer
   * Mitglied dieser Gruppe ist, wird beim Vergeben auch Mitglied aller
   * Elterngruppen; die Auswertung kennt die Hierarchie nicht. `null` = bewusst
   * keine Elterngruppe. Siehe `src/common/groupHierarchy.ts`.
   */
  parentId?: string | null;
  /**
   * Modules this group has switched off (`FeatureId`). Missing means all are
   * on. Read only through `src/common/features.ts`.
   */
  disabledFeatures?: string[];
}

// Die Sperrliste steht in `common/`, damit die reine Berechtigungslogik sie
// ohne Import aus `app/` nutzen kann; hier nur weitergereicht.
export {
  ALL_USERS_GROUP_ID,
  NON_TENANT_GROUP_IDS,
} from '../../common/tenantGroups';

/**
 * Prüft, ob die Gruppen-ID ein echter Mandant ist — die Sperre für jeden
 * gruppenbezogenen Guard.
 *
 * Abgelehnt wird jede ID aus `NON_TENANT_GROUP_IDS`:
 * - `allUsers` steht in den Claims jedes Benutzers und in denen von
 *   Einsatz-Gasttokens (die nur für einen einzigen Einsatz gelten). Ein
 *   „Admin von allUsers" wäre Admin für jeden, ein Fahrtenbuch darunter für
 *   jeden Empfänger eines Gastlinks lesbar.
 * - `kostenersatz` war die frühere Berechtigungsgruppe („Zugang zur
 *   Kostenersatz-Funktion") und ist keine Feuerwehr. Seit den Gruppenrollen
 *   ist Kostenersatz eine Rolle je Gruppe; die ID bleibt gesperrt, solange sie
 *   in Altbeständen von `user.groups` und in Claims stehen kann.
 *
 * Steht in diesem reinen Datenmodul und nicht bei den Guards, damit sowohl
 * `actionPermissionRequired` (src/app/groups/permissionGuard.ts) als auch
 * `assertFahrtenbuchGroup` (Fahrtenbuch) dieselbe Regel benutzen, ohne dass
 * eines der beiden das andere importieren muss. Dieselbe Sperre steht in
 * `member()` in den Firestore-Regeln.
 */
export function assertTenantGroup(groupId: string) {
  if (!groupId) {
    throw new ApiException('groupId missing', { status: 400 });
  }
  if (NON_TENANT_GROUP_IDS.includes(groupId)) {
    throw new ApiException(`${groupId} is not a valid group`, { status: 400 });
  }
}

/**
 * Known groups with predefined IDs
 */
export const KNOWN_GROUPS: Group[] = [
  {
    id: 'ffnd',
    name: 'FF Neusiedl am See',
    description: 'Mitglieder der FF Neusiedl am See',
  },
  {
    id: 'allUsers',
    name: 'Alle Benutzer',
    description: 'Alle registrierten Benutzer',
  },
];
