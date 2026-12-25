import 'server-only';

import type { FirecallItem, FirecallLayer } from '../../components/firebase/firestore';
import type { HoseLineDraft, WaterSupplyCandidate } from '../../common/waterSupply';
import type { ToolHandlerDeps } from '../../hooks/aiAssistant/toolHandlers';
import {
  type PositionSpec,
  resolveOriginFrom,
} from '../../hooks/aiAssistant/resolveOrigin';
import type { ResolvedOrigin } from '../../hooks/aiAssistant/types';
import { defaultPosition } from '../../hooks/constants';
import { queryClustersAdmin } from './clusterQuery';
import type { McpWriteContext } from './writeOps';
import { addMcpFirecallItem, updateMcpFirecallItem } from './writeOps';

/**
 * Die serverseitige Ausprägung von `ToolHandlerDeps`.
 *
 * Damit laufen die **gleichen** Tool-Handler wie im Browser
 * (`executeToolCall`), nur mit dem Admin SDK statt dem Client-SDK. Ein
 * zweites Tool-Set wäre die Garantie dafür, dass die beiden Wege irgendwann
 * unterschiedliche Elemente erzeugen.
 *
 * Drei Dinge gibt es serverseitig nicht, und alle drei sind hier bewusst
 * abgebildet statt weggelassen:
 *
 * - **Keine Karte.** `map` ist `null`; der Rückfall für Positionsangaben ist
 *   der Einsatzort und, wenn der fehlt, die Ortsmitte aus `constants.ts`.
 * - **Keine Benutzerposition**, außer die Uhr schickt eine. Ein
 *   `userPosition`-Wunsch fällt sonst auf den Einsatzort zurück — und die zurückgegebene Bezeichnung sagt das.
 * - **Kein Gedächtnis zwischen Aufrufen.** Der MCP-Transport ist zustandslos;
 *   `lastCreatedItem` bleibt leer, ein Tool-Call muss sein Ziel benennen.
 */

export interface ServerToolDepsInput {
  write: McpWriteContext;
  existingItems: FirecallItem[];
  /** Ebenen des Einsatzes. Eine aktive Ebene gibt es ohne Oberfläche nicht. */
  layers?: FirecallLayer[];
  /** Einsatzort, sofern gesetzt. */
  einsatzort?: { lat: number; lng: number };
  /** Where the user is. Only the watch sends it, an MCP client has no position. */
  userPosition?: { lat: number; lng: number };
  /** Darf dieser Aufruf schreiben? Ohne Schreibrecht werfen die Schreibpfade. */
  canWrite: boolean;
}

export interface ServerToolDeps extends ToolHandlerDeps {
  /** Leitungsvorschläge dieser Runde — im Browser ein Kartenzustand, hier ein Ergebnis. */
  collectedDrafts: HoseLineDraft[];
}

export class McpWriteForbiddenError extends Error {}

export function createServerToolDeps({
  write,
  existingItems,
  layers = [],
  einsatzort,
  userPosition,
  canWrite,
}: ServerToolDepsInput): ServerToolDeps {
  const waterSupplyResults: { current: WaterSupplyCandidate[] } = { current: [] };
  const collectedDrafts: HoseLineDraft[] = [];

  const fallback: ResolvedOrigin = einsatzort
    ? {
        lat: einsatzort.lat,
        lng: einsatzort.lng,
        type: 'einsatzort',
        label: 'dem Einsatzort',
      }
    : {
        lat: defaultPosition.lat,
        lng: defaultPosition.lng,
        type: 'mapCenter',
        label: 'der Ortsmitte (kein Einsatzort gesetzt)',
      };

  const resolveOrigin = (positionSpec: PositionSpec | undefined) =>
    resolveOriginFrom(positionSpec, {
      fallback,
      einsatzort: einsatzort
        ? {
            lat: einsatzort.lat,
            lng: einsatzort.lng,
            type: 'einsatzort',
            label: 'dem Einsatzort',
          }
        : undefined,
      userPosition: userPosition
        ? { ...userPosition, type: 'userPosition', label: 'deinem Standort' }
        : undefined,
      existingItems,
    });

  const assertWrite = () => {
    if (!canWrite) {
      throw new McpWriteForbiddenError(
        'this access token may not write (scope einsatz:write is missing or writing is disabled)',
      );
    }
  };

  return {
    collectedDrafts,
    existingItems,
    layers,
    map: null,
    defaultPosition,
    lastCreatedItem: null,
    setLastCreatedItem: () => {
      // Zustandslos: Es gibt keinen nächsten Aufruf, der sich daran erinnern
      // könnte.
    },
    // Das Fahrtenbuch liegt an der Gruppe, nicht am Einsatz, und der
    // MCP-Zugang ist auf einen Einsatz ausgestellt (`authorizeFirecall`) —
    // seine Berechtigung sagt nichts über die Mitgliedschaft in der Gruppe
    // aus, die `actionGroupMemberRequired` verlangt. Deshalb kein Weg dorthin;
    // das MCP-Werkzeugset bietet die Fahrt auch gar nicht erst an.
    createFahrtenbuchEntry: async () => ({
      success: false,
      message: 'Das Fahrtenbuch ist über den MCP-Zugang nicht erreichbar.',
    }),
    getFahrtenbuchCounters: async () => ({
      success: false,
      message: 'Das Fahrtenbuch ist über den MCP-Zugang nicht erreichbar.',
    }),
    // Nicht nur fehlend, sondern bewusst ausgesperrt: Ein über MCP entsendeter
    // Trupp hätte niemanden, dessen Gerät die Warnungen abonniert — die
    // Push-Registrierung gibt es nur im Browser.
    runAtemschutzTruppCommand: async () => ({
      success: false,
      message: 'Die Atemschutzüberwachung ist über den MCP-Zugang nicht erreichbar.',
    }),
    // Das Gedächtnis des Sprach-Assistenten liegt im Browser eines Geräts; ein
    // MCP-Client hat keins, und ein Speicher je Aufruf wäre keiner.
    runMemoryCommand: () => ({
      success: false,
      message: 'Das Gedächtnis des Sprach-Assistenten ist über den MCP-Zugang nicht erreichbar.',
      notes: [],
    }),
    resolveOrigin,
    resolvePosition: async (positionSpec) => {
      const { lat, lng } = await resolveOrigin(positionSpec);
      return { lat, lng };
    },
    addFirecallItem: async (item: FirecallItem) => {
      assertWrite();
      return addMcpFirecallItem(write, item);
    },
    updateFirecallItem: async (item: FirecallItem) => {
      assertWrite();
      const previous = existingItems.find((entry) => entry.id === item.id);
      await updateMcpFirecallItem(write, item, previous);
    },
    findWaterSupply: queryClustersAdmin,
    waterSupplyResults,
    proposeHoseLineDrafts: (drafts) => {
      // Im Browser zeichnet das Entwürfe in die Karte. Hier gibt es keine
      // Karte — die Vorschläge werden gesammelt und mit der Tool-Antwort
      // zurückgegeben, damit der Client sie nennen kann.
      collectedDrafts.splice(0, collectedDrafts.length, ...drafts);
    },
  };
}
