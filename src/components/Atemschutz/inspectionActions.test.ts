import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Inspection } from '../../common/atemschutzInspection';
import { TEST_INSPECTION_TYPES } from '../../test-utils/inspectionTypes';

vi.mock('server-only', () => ({}));

const { permissionMock, memberMock, transaction, docs, copyMock, deleteImagesMock, setMock, updateMock } =
  vi.hoisted(() => ({
    permissionMock: vi.fn(),
    memberMock: vi.fn(),
    transaction: { set: vi.fn() },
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
        create: async (data: Record<string, unknown>) => void docs.set(full, data),
      };
    },
  });
  type Ref = ReturnType<ReturnType<typeof collection>['doc']>;
  // Writes become visible for the next call, as after a commit.
  const runTransaction = async (run: (tx: unknown) => Promise<unknown>) => {
    const writes: (() => void)[] = [];
    const result = await run({
      get: (ref: Ref) => ref.get(),
      set: (ref: Ref, data: Record<string, unknown>) => {
        transaction.set(ref, data);
        writes.push(() => docs.set(ref.path, data));
      },
      update: (ref: Ref, data: Record<string, unknown>) => {
        writes.push(() => docs.set(ref.path, { ...docs.get(ref.path), ...data }));
      },
    });
    writes.forEach((write) => write());
    return result;
  };
  return { firestore: { collection, runTransaction } };
});

import {
  changeInspection,
  closeInspection,
  deleteInspection,
  exportInspectionPdf,
  inspectionImageUrls,
  reopenInspection,
  saveInspectionTypes,
  startInspection,
} from './inspectionActions';

const ID = '11111111-2222-4333-8444-555555555555';
const DOC = `groups/ffnd/atemschutzPruefung/${ID}`;
const TYPES_DOC = 'groups/ffnd/groupConfig/atemschutzPruefarten';
const PHOTO = `${DOC}/a.jpg`;

const stored = () => docs.get(DOC) as unknown as Inspection;
const change = (step: Parameters<typeof changeInspection>[2]) =>
  changeInspection('ffnd', ID, step);
const rate = (pointId: string, result: 'ok' | 'defect', inspectorName = 'Max Muster') =>
  change({ kind: 'rate', geraetId: 'm1', pointId, result, inspectorName });
const rateRest = (inspectorName = 'Max Muster') =>
  change({ kind: 'rateOpenOk', geraetId: 'm1', inspectorName });

/** An open inspection with one mask and no rating. */
async function openWithMask() {
  docs.set(DOC, {
    status: 'open',
    revision: 0,
    typeId: 'monat',
    typeName: 'Monatsprüfung',
    date: '2026-01-10',
    devices: [],
    passed: false,
    deleted: false,
  });
  expect(await change({ kind: 'addDevice', geraetId: 'm1' })).toEqual({
    success: true,
    revision: 1,
  });
}

function asHelper() {
  permissionMock.mockRejectedValue(new Error('user lacks atemschutz.pruefen in group ffnd'));
}

beforeEach(() => {
  vi.clearAllMocks();
  docs.clear();
  docs.set(TYPES_DOC, { types: TEST_INSPECTION_TYPES });
  const session = { user: { id: 'u1', name: 'Paula Beispiel' } };
  permissionMock.mockResolvedValue(session);
  memberMock.mockResolvedValue(session);
});

describe('startInspection', () => {
  it('requires atemschutz.pruefen in the group', async () => {
    asHelper();
    expect(await startInspection('ffnd', 'monat')).toEqual({
      success: false,
      error: 'notPermitted',
    });
    expect(permissionMock).toHaveBeenCalledWith('ffnd', 'atemschutz.pruefen', 'atemschutz');
  });

  it('creates an open inspection without devices', async () => {
    const { id } = await startInspection('ffnd', 'monat');
    expect(docs.get(`groups/ffnd/atemschutzPruefung/${id}`)).toMatchObject({
      status: 'open',
      typeName: 'Monatsprüfung',
      devices: [],
      createdBy: 'u1',
    });
    expect(await startInspection('ffnd', 'gone')).toEqual({ success: false, error: 'typeMissing' });
  });
});

describe('changeInspection', () => {
  it('lets every member of the group work on an open inspection', async () => {
    await openWithMask();
    asHelper();
    expect((await rate('sicht', 'ok', 'Eva Beispiel')).success).toBe(true);
    expect(stored().devices[0].inspectorNames).toEqual(['Eva Beispiel']);

    memberMock.mockRejectedValue(new Error('user is not a member of group ffnd'));
    expect(await rate('sicht', 'defect')).toEqual({ success: false, error: 'notInGroup' });
  });

  it('applies each step to the current state', async () => {
    await openWithMask();
    await rate('sicht', 'ok', 'Max Muster');
    // Sent by somebody who has not seen the first rating yet.
    expect(await rate('dichtheit', 'defect', 'Eva Beispiel')).toEqual({
      success: true,
      revision: 3,
    });
    expect(stored().devices[0].points.map((p) => p.result)).toEqual([
      'ok',
      'defect',
      undefined,
      undefined,
    ]);
  });

  it('keeps date and inspected devices out of the reach of helpers', async () => {
    await openWithMask();
    await rate('sicht', 'ok');
    asHelper();
    expect(await change({ kind: 'date', date: '2026-01-11' })).toMatchObject({
      error: 'notPermitted',
    });
    expect(await change({ kind: 'removeDevice', geraetId: 'm1' })).toMatchObject({
      error: 'removeNotPermitted',
    });
    expect(stored().devices).toHaveLength(1);
  });

  it('deletes the file of a removed photo', async () => {
    await openWithMask();
    await change({ kind: 'addImage', geraetId: 'm1', path: PHOTO });
    await change({ kind: 'removeImage', geraetId: 'm1', path: PHOTO });
    expect(deleteImagesMock).toHaveBeenLastCalledWith([PHOTO]);
  });

  it('changes neither a closed nor a deleted inspection', async () => {
    // Without a status: recorded before inspections could be open.
    docs.set(DOC, { devices: [], deleted: false });
    expect(await rateRest()).toMatchObject({ error: 'inspectionClosed' });
    docs.set(DOC, { status: 'open', devices: [], deleted: true });
    expect(await rateRest()).toMatchObject({ error: 'inspectionGone' });
  });
});

describe('closeInspection', () => {
  const defectWrites = () =>
    transaction.set.mock.calls.filter(([ref]) => ref.path.startsWith('groups/ffnd/mangel/'));

  it('is reserved for the role and needs every point rated', async () => {
    await openWithMask();
    await rate('sicht', 'ok');
    expect(await closeInspection('ffnd', ID)).toEqual({
      success: false,
      error: 'pointsIncomplete',
    });
    await rateRest();
    asHelper();
    expect(await closeInspection('ffnd', ID)).toEqual({ success: false, error: 'notPermitted' });
    expect(stored().status).toBe('open');
  });

  it('closes a passed inspection without a defect', async () => {
    await openWithMask();
    await rateRest();
    expect(await closeInspection('ffnd', ID)).toEqual({ success: true });
    expect(stored()).toMatchObject({
      status: 'closed',
      passed: true,
      closedByName: 'Paula Beispiel',
    });
    expect(stored()).not.toHaveProperty('id');
    expect(defectWrites()).toHaveLength(0);
  });

  it('reports a defect once, also after reopening', async () => {
    await openWithMask();
    await rate('dichtheit', 'defect', 'Eva Beispiel');
    await rateRest('Max Muster');
    await change({ kind: 'addImage', geraetId: 'm1', path: PHOTO });
    expect(defectWrites()).toHaveLength(0);

    await closeInspection('ffnd', ID);
    const [[defectRef, defect]] = defectWrites();
    expect(defect).toMatchObject({
      itemType: 'atemschutz',
      itemId: 'm1',
      status: 'open',
      reportedByName: 'Eva Beispiel, Max Muster',
      description: 'Monatsprüfung 10.01.2026: Dichtheit',
      images: [`groups/ffnd/mangel/${defectRef.id}/a.jpg`],
    });
    expect(copyMock).toHaveBeenCalledWith(PHOTO, defect.images[0]);
    expect(stored().devices[0].mangelId).toBe(defectRef.id);

    await reopenInspection('ffnd', ID);
    expect(stored().status).toBe('open');
    expect(await closeInspection('ffnd', ID)).toEqual({ success: true });
    expect(defectWrites()).toHaveLength(1);
  });

  it('stops when somebody changed the inspection in between', async () => {
    await openWithMask();
    await rate('dichtheit', 'defect');
    await rateRest();
    await change({ kind: 'addImage', geraetId: 'm1', path: PHOTO });
    copyMock.mockImplementationOnce(async () => {
      docs.set(DOC, { ...stored(), revision: 99 });
    });
    expect(await closeInspection('ffnd', ID)).toEqual({
      success: false,
      error: 'inspectionChanged',
    });
    expect(defectWrites()).toHaveLength(0);
    expect(stored().status).toBe('open');
  });
});

describe('exportInspectionPdf', () => {
  it('prints no unfinished inspection', async () => {
    await openWithMask();
    expect(await exportInspectionPdf('ffnd', ID)).toEqual({
      success: false,
      error: 'inspectionOpen',
    });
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
    expect(memberMock).toHaveBeenCalledWith('ffnd', 'atemschutz');
  });
});
