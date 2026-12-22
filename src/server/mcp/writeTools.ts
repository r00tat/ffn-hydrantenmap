import 'server-only';

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import { isTruthy } from '../../common/boolish';
import type { FirecallItem } from '../../components/firebase/firestore';
import { DIRECTIONS } from '../../hooks/aiAssistant/resolveOrigin';
import { executeToolCall } from '../../hooks/aiAssistant/toolHandlers';
import { authorizationMessage, authorizeFirecall } from './authorizeFirecall';
import { loadFirecallItems, loadFirecallLayers } from './firecallData';
import { createServerToolDeps, McpWriteForbiddenError } from './serverToolDeps';
import { errorResult, jsonResult } from './toolResult';
import type { McpUser } from './userAccess';
import { TOOL_DISABLED_MESSAGE, TOOL_FEATURES } from '../../hooks/aiAssistant/toolFeatures';
import { groupHasFeature } from '../groups/featureCheck';

/**
 * Schreibende Tools (Scope `einsatz:write`).
 *
 * **Sie führen dieselben Handler aus wie der Browser-Assistent.** Ein
 * `create_item` wird auf denselben `createMarker`/`createVehicle`/…-Aufruf
 * abgebildet, den Gemini im Browser auslöst; die Unterschiede stecken
 * ausschließlich in den Abhängigkeiten (`createServerToolDeps`). Ein zweites
 * Tool-Set nebenher wäre die sichere Zusage, dass die beiden Wege irgendwann
 * verschiedene Elemente erzeugen.
 *
 * Zusätzlich zum Scope steht ein Schalter davor: `MCP_WRITE_ENABLED`. Er ist
 * in dev und prod an und dient als Notaus, der die Tools ohne Code-Änderung
 * wieder abschaltet — siehe `docs/mcp-server.md`.
 */

export function mcpWriteEnabled(): boolean {
  return isTruthy(process.env.MCP_WRITE_ENABLED);
}

/** Elementtyp → Handler des gemeinsamen Tool-Sets. */
const CREATE_HANDLERS: Record<string, string> = {
  marker: 'createMarker',
  vehicle: 'createVehicle',
  rohr: 'createRohr',
  circle: 'createCircle',
  el: 'createMarker',
  assp: 'createMarker',
  tacticalUnit: 'createTacticalUnit',
};

export const CREATABLE_ITEM_TYPES = Object.keys(CREATE_HANDLERS);

const positionSchema = z
  .object({
    type: z
      .enum(['coordinates', 'address', 'einsatzort', 'atItem', 'nearItem', 'auto'])
      .describe(
        'Woher die Position kommt. Ohne Angabe der Einsatzort; "atItem"/"nearItem" ' +
          'beziehen sich über `itemName` auf ein vorhandenes Element.',
      ),
    lat: z.number().optional(),
    lng: z.number().optional(),
    address: z.string().optional(),
    itemName: z.string().optional(),
    direction: z
      .enum(DIRECTIONS as [string, ...string[]])
      .optional()
      .describe(
        'Seite (left/right/above/below) oder Himmelsrichtung (north … southwest) ' +
          'vom Element bei "nearItem", auf der genordeten Karte',
      ),
    distance: z
      .number()
      .positive()
      .optional()
      .describe('Abstand zum Element in Metern bei "nearItem", Standard 20'),
  })
  .optional();

const firecallId = z.string().min(1).describe('ID des Einsatzes');

const layerName = z
  .string()
  .optional()
  .describe('Name oder ID der Ebene (siehe `list_layers`), in die das Element kommt');

const fieldValues = z
  .array(
    z.object({
      field: z.string().describe('Schlüssel oder Bezeichnung des Datenfelds der Ebene'),
      value: z.union([z.string(), z.number(), z.boolean()]),
      unit: z
        .string()
        .optional()
        .describe('Einheit des Werts, z.B. "mSv/h"; wird in die Einheit des Felds umgerechnet'),
    }),
  )
  .optional()
  .describe('Werte für die Datenfelder der Ebene, z.B. eine Dosisleistung');

export interface WriteToolContext {
  user: McpUser;
  clientId: string;
  clientName?: string;
}

export function registerWriteTools(
  server: McpServer,
  { user, clientId, clientName }: WriteToolContext,
): void {
  /**
   * Autorisierung, Elemente laden und die Abhängigkeiten bauen — für jeden
   * schreibenden Aufruf einmal. Der Transport ist zustandslos, es gibt nichts
   * zwischen zwei Aufrufen zu behalten.
   */
  async function prepare(id: string) {
    const firecall = await authorizeFirecall(user, id, { requireWrite: true });
    const [existingItems, layers] = await Promise.all([
      loadFirecallItems(id),
      loadFirecallLayers(id),
    ]);
    return {
      firecall,
      deps: createServerToolDeps({
        write: {
          firecallId: id,
          user: user.uid,
          clientId,
          clientName,
        },
        existingItems,
        layers,
        einsatzort:
          firecall.lat && firecall.lng
            ? { lat: firecall.lat, lng: firecall.lng }
            : undefined,
        canWrite: true,
      }),
    };
  }

  async function run(
    id: string,
    name: string,
    args: Record<string, unknown>,
  ) {
    if (!mcpWriteEnabled()) {
      return errorResult(
        'Schreibende Tools sind auf dieser Instanz nicht freigeschaltet (MCP_WRITE_ENABLED).',
      );
    }
    let prepared;
    try {
      prepared = await prepare(id);
    } catch (err) {
      return errorResult(authorizationMessage(err));
    }
    const feature = TOOL_FEATURES[name];
    if (feature && !(await groupHasFeature(prepared.firecall.group, feature))) {
      return errorResult(TOOL_DISABLED_MESSAGE);
    }

    try {
      const result = await executeToolCall({ name, args }, prepared.deps);
      if (!result.success) {
        return errorResult(result.message);
      }
      return jsonResult({
        message: result.message,
        createdItemId: result.createdItemId,
        drafts: prepared.deps.collectedDrafts.length
          ? prepared.deps.collectedDrafts
          : undefined,
      });
    } catch (err) {
      if (err instanceof McpWriteForbiddenError) {
        return errorResult(err.message);
      }
      throw err;
    }
  }

  server.registerTool(
    'create_diary_entry',
    {
      title: 'Einsatztagebuch-Eintrag anlegen',
      description:
        'Legt einen Eintrag im Einsatztagebuch an. Der Eintrag wird als maschinell ' +
        'erzeugt gekennzeichnet und im Auditlog des Einsatzes vermerkt.',
      inputSchema: z.object({
        firecallId,
        beschreibung: z.string().min(1).describe('Text des Eintrags'),
        name: z.string().optional().describe('Kurzbezeichnung, Vorgabe "Eintrag"'),
        art: z
          .enum(['M', 'B', 'F'])
          .optional()
          .describe('M = Meldung, B = Befehl, F = Funkspruch'),
        von: z.string().optional(),
        an: z.string().optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ firecallId: id, ...args }) => run(id, 'createDiary', args),
  );

  server.registerTool(
    'create_gb_entry',
    {
      title: 'Geschäftsbuch-Eintrag anlegen',
      description:
        'Legt einen Eintrag im Geschäftsbuch an. Wird als maschinell erzeugt ' +
        'gekennzeichnet und im Auditlog vermerkt.',
      inputSchema: z.object({
        firecallId,
        name: z.string().min(1).describe('Betreff des Eintrags'),
        ausgehend: z
          .boolean()
          .optional()
          .describe('true = ausgehend, false = eingehend'),
        von: z.string().optional(),
        an: z.string().optional(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ firecallId: id, ...args }) => run(id, 'createGb', args),
  );

  server.registerTool(
    'create_item',
    {
      title: 'Element anlegen',
      description:
        `Legt ein Element auf der Einsatzkarte an. Mögliche Typen: ${CREATABLE_ITEM_TYPES.join(', ')}. ` +
        'Ohne Positionsangabe wird der Einsatzort verwendet.',
      inputSchema: z.object({
        firecallId,
        type: z.enum(CREATABLE_ITEM_TYPES as [string, ...string[]]),
        name: z.string().min(1),
        beschreibung: z.string().optional(),
        position: positionSchema,
        color: z.string().optional().describe('Farbe als Hex-Wert, z.B. "#ff0000"'),
        zeichen: z.string().optional().describe('Taktisches Zeichen (nur marker)'),
        radius: z.number().optional().describe('Radius in m (nur circle)'),
        art: z.string().optional().describe('Rohrart B/C/D/HD/Wasserwerfer (nur rohr)'),
        durchfluss: z.number().optional().describe('Durchfluss in l/min (nur rohr)'),
        fw: z.string().optional().describe('Feuerwehr (vehicle, tacticalUnit)'),
        besatzung: z
          .string()
          .optional()
          .describe(
            'Mannschaft ohne Kommandant — die Zahl hinter dem Doppelpunkt der ' +
              'Schreibweise „1:8", hier also "8" (nur vehicle)',
          ),
        kategorie: z
          .string()
          .optional()
          .describe(
            'Art des Einsatzmittels: "fahrzeug", "boot", "anhaenger" oder ' +
              '"aufbau". Ohne Angabe aus dem Namen abgeleitet (nur vehicle)',
          ),
        ats: z.number().optional().describe('Atemschutzträger'),
        alarmierung: z.string().optional(),
        eintreffen: z.string().optional(),
        unitType: z.string().optional().describe('Art der taktischen Einheit, z.B. "zug"'),
        mann: z.number().optional().describe('Mannschaftsstärke (nur tacticalUnit)'),
        fuehrung: z.string().optional().describe('Führung (nur tacticalUnit)'),
        layer: layerName.describe('Ebene (nur marker, el, assp)'),
        values: fieldValues.describe('Datenfelder der Ebene (nur marker, el, assp)'),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ firecallId: id, type, ...args }) => {
      const handler = createCallFor(type, args)!;
      return run(id, handler.name, handler.args);
    },
  );

  server.registerTool(
    'update_item',
    {
      title: 'Element ändern',
      description:
        'Ändert ein vorhandenes Element. Das Ziel wird über `itemId` benannt oder über ' +
        '`itemName` gesucht — die Suche trifft auch über Name und Feuerwehr zusammen.',
      inputSchema: z.object({
        firecallId,
        itemId: z.string().optional(),
        itemName: z.string().optional(),
        updates: z.object({
          name: z.string().optional(),
          beschreibung: z.string().optional(),
          color: z.string().optional(),
          position: positionSchema,
          rotation: z
            .number()
            .optional()
            .describe('Drehung in Grad im Uhrzeigersinn, nur Fahrzeug und Rohr'),
          rotateBy: z
            .number()
            .optional()
            .describe('Um so viele Grad weiterdrehen, positiv im Uhrzeigersinn'),
          layer: layerName,
          values: fieldValues,
          fw: z.string().optional().describe('Feuerwehr (vehicle, tacticalUnit)'),
          kategorie: z.string().optional().describe('Art des Einsatzmittels (vehicle)'),
          besatzung: z.string().optional().describe('Mannschaft ohne Kommandant (vehicle)'),
          ats: z.number().optional().describe('Atemschutzträger (vehicle, tacticalUnit)'),
          alarmierung: z.string().optional().describe('Zeitpunkt, ISO oder "14:30" (vehicle, tacticalUnit)'),
          eintreffen: z.string().optional().describe('Zeitpunkt, ISO oder "14:30" (vehicle, tacticalUnit)'),
          abruecken: z.string().optional().describe('Zeitpunkt, ISO oder "14:30" (vehicle, tacticalUnit)'),
          fremd: z.boolean().optional().describe('Fremdorganisation (vehicle)'),
          unitType: z.string().optional().describe('Art der Einheit (tacticalUnit)'),
          mann: z.number().optional().describe('Mannschaftsstärke (tacticalUnit)'),
          fuehrung: z.string().optional().describe('Einheitsführer (tacticalUnit)'),
          art: z.string().optional().describe('Rohrart (rohr)'),
          durchfluss: z.number().optional().describe('Durchfluss in l/min (rohr)'),
          zeichen: z.string().optional().describe('Taktisches Zeichen (marker)'),
          showLabel: z.boolean().optional().describe('Label anzeigen (marker)'),
          radius: z.number().optional().describe('Radius in m (circle)'),
          fill: z.boolean().optional().describe('Kreis ausfüllen (circle)'),
          opacity: z.number().optional().describe('Deckkraft in Prozent (circle)'),
        }),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ firecallId: id, ...args }) => run(id, 'updateItem', args),
  );

  server.registerTool(
    'edit_layer',
    {
      title: 'Ebene anlegen oder ändern',
      description:
        'Legt eine Ebene an (`action: "create"`) oder ändert eine vorhandene ' +
        '(`action: "update"`, Ziel über `layer`): Name und Datenfelder. Ein Eintrag in ' +
        '`fields`, dessen Bezeichnung einem vorhandenen Feld entspricht oder der es in ' +
        '`field` nennt, ändert dieses; sonst entsteht ein neues Feld. Einheit und Typ ' +
        'eines Felds, das schon Werte hat, bleiben. Berechnete Felder in vorhandenen ' +
        'Elementen werden hier nicht neu gerechnet.',
      inputSchema: z.object({
        firecallId,
        action: z.enum(['create', 'update']),
        layer: z.string().optional().describe('Name oder ID der Ebene (nur update)'),
        name: z.string().optional().describe('Name der neuen Ebene oder neuer Name'),
        fields: z
          .array(
            z.object({
              field: z
                .string()
                .optional()
                .describe('Vorhandenes Feld (Schlüssel oder Bezeichnung), das geändert wird'),
              label: z.string().optional().describe('Bezeichnung, z.B. "Dosisleistung"'),
              unit: z.string().optional().describe('Einheit als Zeichen, z.B. "µSv/h"'),
              type: z.enum(['number', 'text', 'boolean', 'computed']).optional(),
              formula: z
                .string()
                .optional()
                .describe('Formel über die Schlüssel der anderen Felder (nur computed)'),
              defaultValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
            }),
          )
          .optional(),
        removeFields: z.array(z.string()).optional().describe('Zu entfernende Felder'),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ firecallId: id, ...args }) => run(id, 'editLayer', args),
  );

  server.registerTool(
    'delete_item',
    {
      title: 'Element löschen',
      description:
        'Löscht ein Element. Es wird nur als gelöscht markiert (`deleted`), nicht ' +
        'entfernt — die Administration kann es wiederherstellen.',
      inputSchema: z.object({
        firecallId,
        itemId: z.string().optional(),
        itemName: z.string().optional(),
      }),
      annotations: {
        readOnlyHint: false,
        // Ein Soft-Delete ist kein endgültiger Verlust — aber aus Sicht dessen,
        // der die Karte danach ansieht, ist das Element weg. Der Client soll
        // rückfragen.
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ firecallId: id, ...args }) => run(id, 'deleteItem', args),
  );
}

/**
 * Aufruf des gemeinsamen Tool-Sets für einen Elementtyp. EL und ASSP sind im
 * Browser-Assistenten nur Arten von `createMarker`; der MCP-Client behält sie
 * als eigene Typen, weil `type` dort ohnehin gewählt werden muss.
 */
export function createCallFor(
  type: string,
  args: Record<string, unknown>,
): { name: string; args: Record<string, unknown> } | undefined {
  const name = CREATE_HANDLERS[type];
  if (!name) return undefined;
  return { name, args: name === 'createMarker' ? { ...args, kind: type } : args };
}

export type { FirecallItem };
