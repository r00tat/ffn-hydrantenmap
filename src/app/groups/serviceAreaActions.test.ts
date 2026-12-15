import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { permissionRequiredMock, setMock } = vi.hoisted(() => ({
  permissionRequiredMock: vi.fn(),
  setMock: vi.fn(async (_path: string, _data: unknown, _options?: unknown) => {}),
}));

vi.mock('./permissionGuard', () => ({
  actionPermissionRequired: (groupId: string, perm: string) =>
    permissionRequiredMock(groupId, perm),
}));
vi.mock('../../server/firebase/admin', () => ({
  firestore: {
    collection: (collection: string) => ({
      doc: (id: string) => ({
        set: (data: unknown, options?: unknown) => setMock(`${collection}/${id}`, data, options),
      }),
    }),
  },
}));

const { findMunicipalityBoundaries, saveGroupServiceArea } = await import('./serviceAreaActions');

beforeEach(() => {
  vi.clearAllMocks();
  permissionRequiredMock.mockResolvedValue({ user: { id: 'u1' } });
});

describe('saveGroupServiceArea', () => {
  const polygon = [
    { lat: 47.94, lng: 16.83 },
    { lat: 47.94, lng: 16.86 },
    { lat: 47.96, lng: 16.86 },
  ];

  it('schreibt das bereinigte Einsatzgebiet an die Gruppe', async () => {
    const result = await saveGroupServiceArea({
      groupId: 'g1',
      area: { polygon: [...polygon, { lat: 999, lng: 0 }], radiusM: 3000 },
    });
    expect(result.success).toBe(true);
    expect(permissionRequiredMock).toHaveBeenCalledWith('g1', 'gruppe.manage');
    expect(setMock).toHaveBeenCalledWith(
      'groups/g1',
      expect.objectContaining({ einsatzgebiet: { polygon, radiusM: 3000 }, updatedBy: 'u1' }),
      { merge: true },
    );
  });

  it('setzt ohne Angaben auf null zurück', async () => {
    await saveGroupServiceArea({ groupId: 'g1', area: {} });
    expect(setMock.mock.calls[0][1]).toMatchObject({ einsatzgebiet: null });
  });

  it('schreibt nichts ohne Recht', async () => {
    permissionRequiredMock.mockRejectedValue(new Error('forbidden'));
    const result = await saveGroupServiceArea({ groupId: 'g1', area: {} });
    expect(result.success).toBe(false);
    expect(setMock).not.toHaveBeenCalled();
  });
});

describe('findMunicipalityBoundaries', () => {
  it('liefert nur Treffer mit Fläche, als Eckpunkte', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: unknown) =>
      Response.json([
        { display_name: 'Musterdorf, Österreich', type: 'point', geojson: { type: 'Point', coordinates: [16.8, 47.9] } },
        {
          display_name: 'Musterdorf, Bezirk Muster, Österreich',
          type: 'administrative',
          geojson: {
            type: 'Polygon',
            coordinates: [
              [
                [16.8, 47.9],
                [16.9, 47.9],
                [16.9, 48],
                [16.8, 47.9],
              ],
            ],
          },
        },
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await findMunicipalityBoundaries({ groupId: 'g1', query: 'Musterdorf' });
    expect(permissionRequiredMock).toHaveBeenCalledWith('g1', 'gruppe.manage');
    expect(result.candidates).toEqual([
      {
        name: 'Musterdorf, Bezirk Muster, Österreich',
        kind: 'administrative',
        polygon: [
          { lat: 47.9, lng: 16.8 },
          { lat: 47.9, lng: 16.9 },
          { lat: 48, lng: 16.9 },
        ],
      },
    ]);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('polygon_geojson')).toBe('1');
    expect(url.searchParams.get('q')).toBe('Musterdorf');
    vi.unstubAllGlobals();
  });

  it('meldet einen Fehler von Nominatim', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('busy', { status: 503 })));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await findMunicipalityBoundaries({ groupId: 'g1', query: 'Musterdorf' });
    expect(result).toEqual({ success: false, error: 'searchFailed' });
    vi.unstubAllGlobals();
  });
});
