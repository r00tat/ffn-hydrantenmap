import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FirecallItem } from '../../components/firebase/firestore';

vi.mock('server-only', () => ({}));

const { generate, add, items } = vi.hoisted(() => ({
  generate: vi.fn(),
  add: vi.fn(async (_context: unknown, _item: unknown) => ({ id: `new${add.mock.calls.length}` })),
  items: [] as unknown[],
}));
vi.mock('./vertexai', () => ({ generateAssistantContent: generate }));
vi.mock('../firebase/admin', () => ({
  firestore: {
    collection: () => ({ doc: () => ({ collection: () => ({ get: async () => ({ docs: [] }) }) }) }),
  },
}));
vi.mock('../mcp/firecallData', () => ({
  loadFirecallItems: async () => [...items] as FirecallItem[],
  loadFirecallLayers: async () => [],
}));
vi.mock('../mcp/writeOps', () => ({ addMcpFirecallItem: add, updateMcpFirecallItem: vi.fn() }));
vi.mock('../mcp/clusterQuery', () => ({ queryClustersAdmin: vi.fn(async () => []) }));
vi.mock('../groups/featureCheck', () => ({ groupHasFeature: async () => true }));

const { runWearAssistant } = await import('./wearAssistant');

const answer = (...parts: unknown[]) => ({ candidates: [{ content: { role: 'model', parts } }] });
const call = (name: string, args: object, id?: string) => ({
  functionCall: { name, args, ...(id ? { id } : {}) },
  thoughtSignature: 'sig',
});
const input = {
  firecall: { id: 'fc1', name: 'Übung', group: 'ffnd', lat: 47.95, lng: 16.84 } as never,
  user: { uid: 'uid1', email: 'user@example.com' },
  position: { lat: 47.9, lng: 16.8 },
  history: [],
};

beforeEach(() => {
  generate.mockReset();
  add.mockClear();
});

describe('runWearAssistant', () => {
  it('creates a marker where the user stands and returns the answer', async () => {
    const first = answer(
      call('createMarker', { name: 'Sammelstelle', position: { type: 'userPosition' } }, 'c1'),
    );
    generate
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(answer({ text: 'secret', thought: true }, { text: 'Marker gesetzt.' }));
    await expect(runWearAssistant({ ...input, text: 'Marker Sammelstelle' })).resolves.toBe(
      'Marker gesetzt.',
    );
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ firecallId: 'fc1', user: 'user@example.com' }),
      expect.objectContaining({ type: 'marker', name: 'Sammelstelle', lat: 47.9, lng: 16.8 }),
    );
    const { contents } = generate.mock.calls[1][0];
    // The model rejects its own call without the signature.
    expect(contents.at(-2)).toBe(first.candidates[0].content);
    expect(contents.at(-1).parts[0].functionResponse).toMatchObject({ id: 'c1', name: 'createMarker' });
  });

  it('refers to what it has just created', async () => {
    generate
      .mockResolvedValueOnce(
        answer(
          call('createMarker', { name: 'A', position: { type: 'userPosition' } }),
          call('createMarker', { name: 'B', position: { type: 'atItem' } }),
        ),
      )
      .mockResolvedValueOnce(answer({ text: 'Erledigt.' }));
    await runWearAssistant({ ...input, text: 'zwei Marker' });
    expect(add.mock.calls[1][1]).toMatchObject({ name: 'B', lat: 47.9, lng: 16.8 });
  });

  it('neither offers nor carries out tools that need the phone', async () => {
    generate
      .mockResolvedValueOnce(answer(call('createFahrtenbuchEntry', {})))
      .mockResolvedValueOnce(answer({ text: 'Das geht nur am Handy.' }));
    await runWearAssistant({ ...input, text: 'Fahrt eintragen' });
    const { tools, contents } = generate.mock.calls[0][0];
    const names = tools[0].functionDeclarations.map((t: { name: string }) => t.name);
    expect(names).toContain('createDiary');
    expect(names).not.toContain('createFahrtenbuchEntry');
    expect(contents.at(-1).parts[0].functionResponse.response.result.success).toBe(false);
  });

  it('passes on the conversation so far', async () => {
    generate.mockResolvedValueOnce(answer({ text: 'Ja.' }));
    await runWearAssistant({
      ...input,
      text: 'und jetzt?',
      history: [{ user: 'Hallo', answer: 'Guten Tag.' }],
    });
    const { contents } = generate.mock.calls[0][0];
    expect(contents.slice(0, 2)).toEqual([
      { role: 'user', parts: [{ text: 'Hallo' }] },
      { role: 'model', parts: [{ text: 'Guten Tag.' }] },
    ]);
  });

  it('fails without any answer instead of confirming something', async () => {
    generate.mockResolvedValueOnce({ candidates: [] });
    await expect(runWearAssistant({ ...input, text: 'x' })).rejects.toThrow('no answer');
  });
});
