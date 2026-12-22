import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InspectionInput } from '../../common/atemschutzInspection';
import { TEST_INSPECTION_TYPES } from '../../test-utils/inspectionTypes';

vi.mock('server-only', () => ({}));

const { permissionMock, memberMock, batch, docs, copyMock, deleteImagesMock, setMock, updateMock } =
  vi.hoisted(() => ({
    permissionMock: vi.fn(),
    memberMock: vi.fn(),
    batch: { set: vi.fn(), create: vi.fn(), commit: vi.fn() },
    docs: new Map<string, Record<string, unknown>>(),
    copyMock: vi.fn(),
    deleteImagesMock: vi.fn(),
    setMock: vi.fn(),
    updateMock: vi.fn(),
  }));

vi.mock('../../app/auth', () => ({ actionPermissionRequired: permissionMock }));
vi.mock('../Fahrtenbuch/authGuards', () => ({ actionGroupMemberRequired: memberMock }));
vi.mock('../firebase/firestore', () => ({ GROUP_COLLECTION_ID: 'groups' }));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));
vi.mock('./atemschutzStammdaten', () => ({
  loadGeraete: async () => [
    { id: 'm1', typ: 'maske', bezeichnung: 'Vollmaske', inventarNr: 'MU-1', active: true },
  ],
}));
vi.mock('./renderFuellprotokollPdf', () => ({ renderFuellprotokollPdf: vi.fn() }));
vi.mock('./renderInspectionPdf', () => ({ renderInspectionPdf: vi.fn() }));
vi.mock('../../server/groups/stammdatenStore', () => ({}));
vi.mock('../Fahrtenbuch/mangelImageStore', () => ({
  deleteMangelImages: deleteImagesMock,
  signMangelImages: async (paths: string[]) => paths.map((path) => `signed:${path}`),
}));
vi.mock('../../server/firebase/storageBucket', () => ({
  getDefaultStorageBucket: async () => ({
    file: (path: string) => ({ path, copy: (target: { path: string }) => copyMock(path, target.path) }),
  }),
}));
vi.mock('../../server/firebase/admin', () => {
  const collection = (path: string) => ({
    doc: (id: string) => {
      const full = `${path}/${id}`;
      return {
        path: full,
        id,
        collection: (name: string) => collection(`${full}/${name}`),
        get: async () => ({ id, exists: docs.has(full), data: () => docs.get(full) }),
        set: (data: unknown) => setMock(full, data),
        update: (data: unknown) => updateMock(full, data),
      };
    },
  });
  return { firestore: { collection, batch: () => batch } };
});

import {
  deleteInspection,
  inspectionImageUrls,
  saveInspection,
  saveInspectionTypes,
} from './inspectionActions';

const ID = '11111111-2222-4333-8444-555555555555';
const DOC = `groups/ffnd/atemschutzPruefung/${ID}`;
const TYPES_DOC = 'groups/ffnd/groupConfig/atemschutzPruefarten';
const PHOTO = `${DOC}/a.jpg`;

function input(result: 'ok' | 'defect' = 'ok', images?: string[]): InspectionInput {
  return {
    typeId: 'monat',
    date: '2026-01-10',
    inspectorName: 'Max Muster',
    devices: [
      {
        geraetId: 'm1',
        images,
        points: ['sicht', 'dichtheit', 'ausatemventil', 'sauberkeit'].map((id) => ({
          id,
          result: id === 'dichtheit' ? result : 'ok',
        })),
      },
    ],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  docs.clear();
  docs.set(TYPES_DOC, { types: TEST_INSPECTION_TYPES });
  const session = { user: { id: 'u1', name: 'Paula Beispiel' } };
  permissionMock.mockResolvedValue(session);
  memberMock.mockResolvedValue(session);
});

describe('saveInspection', () => {
  it('requires atemschutz.pruefen in the group', async () => {
    permissionMock.mockRejectedValue(new Error('user lacks atemschutz.pruefen in group ffnd'));
    expect(await saveInspection('ffnd', ID, input(), 'create')).toEqual({
      success: false,
      error: 'notPermitted',
    });
    expect(permissionMock).toHaveBeenCalledWith('ffnd', 'atemschutz.pruefen');
    expect(batch.commit).not.toHaveBeenCalled();
  });

  it('creates a passed inspection without a defect', async () => {
    expect(await saveInspection('ffnd', ID, input(), 'create')).toEqual({ success: true });
    expect(batch.create).toHaveBeenCalledWith(
      expect.objectContaining({ path: DOC }),
      expect.objectContaining({ passed: true, typeName: 'Monatsprüfung', createdBy: 'u1' }),
    );
    expect(batch.set).not.toHaveBeenCalled();
  });

  it('reports a defect with copied photos in the same batch', async () => {
    await saveInspection('ffnd', ID, input('defect', [PHOTO]), 'create');
    const [defectRef, defect] = batch.set.mock.calls[0];
    expect(defectRef.path).toBe(`groups/ffnd/mangel/${defectRef.id}`);
    expect(defect).toMatchObject({
      itemType: 'atemschutz',
      itemId: 'm1',
      status: 'open',
      reportedByName: 'Max Muster',
      description: 'Monatsprüfung 10.01.2026: Dichtheit',
      images: [`groups/ffnd/mangel/${defectRef.id}/a.jpg`],
    });
    expect(copyMock).toHaveBeenCalledWith(PHOTO, defect.images[0]);
    expect(batch.create.mock.calls[0][1].devices[0].mangelId).toBe(defectRef.id);
    expect(batch.commit).toHaveBeenCalledTimes(1);
  });

  it('does not report the defect twice when editing and removes dropped photos', async () => {
    await saveInspection('ffnd', ID, input('defect', [PHOTO]), 'create');
    docs.set(DOC, batch.create.mock.calls[0][1]);
    batch.set.mockClear();

    expect(await saveInspection('ffnd', ID, input('defect'), 'update')).toEqual({ success: true });
    expect(batch.set).toHaveBeenCalledTimes(1);
    expect(batch.set.mock.calls[0][0].path).toBe(DOC);
    expect(deleteImagesMock).toHaveBeenCalledWith([PHOTO]);
  });

  it('rejects a deleted inspection and invalid input', async () => {
    docs.set(DOC, { deleted: true });
    expect(await saveInspection('ffnd', ID, input(), 'update')).toEqual({
      success: false,
      error: 'inspectionGone',
    });
    expect(
      await saveInspection('ffnd', ID, { ...input(), date: '2999-01-01' }, 'create'),
    ).toEqual({ success: false, error: 'dateInFuture' });
    expect((await saveInspection('ffnd', '../x', input(), 'create')).success).toBe(false);
  });
});

describe('deleteInspection', () => {
  it('only marks the document', async () => {
    docs.set(DOC, { deleted: false, devices: [] });
    expect(await deleteInspection('ffnd', ID)).toEqual({ success: true });
    expect(updateMock).toHaveBeenCalledWith(
      DOC,
      expect.objectContaining({ deleted: true, deletedBy: 'u1' }),
    );
  });
});

describe('saveInspectionTypes', () => {
  it('stores nothing when a type has no check point', async () => {
    const type = { id: 'x', name: 'X', active: true, checks: {} };
    expect(await saveInspectionTypes('ffnd', [type])).toEqual({
      success: false,
      error: 'typeWithoutPoints',
    });
    expect(setMock).not.toHaveBeenCalled();
  });
});

describe('inspectionImageUrls', () => {
  it('signs only photos of this inspection, for members', async () => {
    docs.set(DOC, {
      deleted: false,
      images: ['bugReports/x/secret.png'],
      devices: [{ images: [PHOTO] }],
    });
    expect(await inspectionImageUrls('ffnd', ID)).toEqual({
      success: true,
      urls: { [PHOTO]: `signed:${PHOTO}` },
    });
    expect(memberMock).toHaveBeenCalledWith('ffnd');
  });
});
