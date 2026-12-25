import 'server-only';

import type { Content, Part, Tool } from '@google-cloud/vertexai';
import type { FunctionCall } from 'firebase/ai';
import { normalizeSchemaTypes } from '../../common/aiLiveToken';
import {
  ATEMSCHUTZ_TRUPP_COLLECTION_ID,
  type AtemschutzTrupp,
} from '../../common/atemschutz';
import { truppKontext } from '../../components/Atemschutz/truppAssistant';
import { AI_SYSTEM_PROMPT, AI_TOOL_DECLARATIONS } from '../../components/firebase/aiTools';
import {
  FIRECALL_COLLECTION_ID,
  type Firecall,
  type FirecallItem,
} from '../../components/firebase/firestore';
import { MAP_CONTEXT_PREFIX } from '../../hooks/aiAssistant/chatHistory';
import { buildAiContext } from '../../hooks/aiAssistant/contextBuilder';
import { TOOL_DISABLED_MESSAGE, TOOL_FEATURES } from '../../hooks/aiAssistant/toolFeatures';
import { executeToolCall } from '../../hooks/aiAssistant/toolHandlers';
import type { AiAssistantResult } from '../../hooks/aiAssistant/types';
import { firestore } from '../firebase/admin';
import { groupHasFeature } from '../groups/featureCheck';
import { loadFirecallItems, loadFirecallLayers } from '../mcp/firecallData';
import { createServerToolDeps } from '../mcp/serverToolDeps';
import { generateAssistantContent } from './vertexai';

/**
 * The voice assistant for the watch (docs/wear-os.md): recognized text in, a
 * sentence to read aloud out. Same prompt, tools and handlers as in the browser;
 * the dependencies are those of the MCP server plus the position of the watch.
 */

/** Tools that need the page or its device, see `createServerToolDeps`. */
const UNAVAILABLE_TOOLS = new Set([
  'proposeHoseLine',
  'createFahrtenbuchEntry',
  'getFahrtenbuchCounters',
  'createAtemschutzTrupp',
  'setAtemschutzTruppStatus',
  'recordAtemschutzTruppReport',
  'remember',
]);

const WATCH_PROMPT = `

Diese Eingabe kommt von einer Uhr und ist eine automatische Spracherkennung mit möglichen Hörfehlern.
Es gibt keine sichtbare Karte. Positionen ohne Angabe: verwende auto als position.type.
Fahrtenbuch, Atemschutztrupps ändern, Löschleitungen vorschlagen und das Gedächtnis gibt es hier nicht.
Sage in diesem Fall, dass das nur am Handy geht.`;

const MAX_ROUNDS = 5;
/** Items the context and the tools can refer to. */
const MAX_CONTEXT_ITEMS = 1000;

export interface WearAssistantInput {
  firecall: Firecall & { id: string };
  user: { uid: string; email?: string };
  text: string;
  position?: { lat: number; lng: number };
  /** Earlier exchanges of this conversation, oldest first. */
  history: { user: string; answer: string }[];
}

export async function runWearAssistant({
  firecall,
  user,
  text,
  position,
  history,
}: WearAssistantInput): Promise<string> {
  const firecallRef = firestore.collection(FIRECALL_COLLECTION_ID).doc(firecall.id);
  const [existingItems, layers, truppSnap] = await Promise.all([
    loadFirecallItems(firecall.id, MAX_CONTEXT_ITEMS),
    loadFirecallLayers(firecall.id),
    firecallRef.collection(ATEMSCHUTZ_TRUPP_COLLECTION_ID).get(),
  ]);
  const einsatzort =
    firecall.lat && firecall.lng ? { lat: firecall.lat, lng: firecall.lng } : undefined;
  const base = createServerToolDeps({
    write: {
      firecallId: firecall.id,
      user: user.email ?? user.uid,
      clientId: 'watch',
      clientName: 'Uhr-Assistent',
    },
    existingItems,
    layers,
    einsatzort,
    userPosition: position,
    canWrite: true,
  });
  const deps = {
    ...base,
    // "And another one next to it" within one sentence.
    addFirecallItem: async (item: FirecallItem) => {
      const ref = await base.addFirecallItem(item);
      existingItems.push({ ...item, id: ref.id });
      return ref;
    },
    setLastCreatedItem: (item: { id: string; type: string } | null) => {
      deps.lastCreatedItem = item;
    },
  };

  const execute = async (call: FunctionCall): Promise<AiAssistantResult> => {
    const feature = TOOL_FEATURES[call.name];
    if (UNAVAILABLE_TOOLS.has(call.name)) {
      return { success: false, message: 'Das geht nur am Handy.' };
    }
    if (feature && !(await groupHasFeature(firecall.group, feature))) {
      return { success: false, message: TOOL_DISABLED_MESSAGE };
    }
    return executeToolCall(call, deps);
  };

  const center = position ?? einsatzort ?? base.defaultPosition;
  const context = buildAiContext({
    map: null,
    defaultPosition: center,
    existingItems,
    isPositionSet: !!position,
    position: center,
    interactions: [],
    trupps: truppKontext(
      truppSnap.docs.map((d) => ({ ...(d.data() as AtemschutzTrupp), id: d.id })),
    ),
    layers,
  });
  const contents: Content[] = [
    ...history.flatMap((exchange): Content[] => [
      { role: 'user', parts: [{ text: exchange.user }] },
      { role: 'model', parts: [{ text: exchange.answer }] },
    ]),
    {
      role: 'user',
      parts: [{ text }, { text: `${MAP_CONTEXT_PREFIX}\n${JSON.stringify(context)}` }],
    },
  ];
  const tools = [
    {
      functionDeclarations: normalizeSchemaTypes(
        AI_TOOL_DECLARATIONS.filter((tool) => !UNAVAILABLE_TOOLS.has(tool.name)),
      ),
    },
  ] as unknown as Tool[];

  let last: AiAssistantResult | undefined;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const response = await generateAssistantContent({
      systemInstruction: AI_SYSTEM_PROMPT + WATCH_PROMPT,
      contents,
      tools,
    });
    const content = response.candidates?.[0]?.content;
    const parts = content?.parts ?? [];
    const calls = parts.flatMap((part) => (part.functionCall ? [part.functionCall] : []));
    if (calls.length === 0) {
      const answer = parts
        // Thoughts are marked and not meant for the user.
        .filter((part) => !(part as { thought?: boolean }).thought)
        .map((part) => part.text ?? '')
        .join('')
        .trim();
      if (answer || last) return answer || last!.message;
      throw new Error(`no answer (${response.candidates?.[0]?.finishReason ?? 'no candidate'})`);
    }
    // Unchanged, because it carries the thought signatures of the model.
    contents.push(content!);
    const results: Part[] = [];
    for (const call of calls) {
      const { id } = call as { id?: string };
      last = await execute({ name: call.name, args: call.args ?? {} });
      results.push({
        functionResponse: { ...(id ? { id } : {}), name: call.name, response: { result: last } },
      });
    }
    contents.push({ role: 'user', parts: results });
  }
  if (last?.success) return last.message;
  throw new Error('too many tool rounds');
}
