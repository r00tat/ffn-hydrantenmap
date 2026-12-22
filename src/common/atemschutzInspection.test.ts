import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AtemschutzGeraet } from './atemschutz';
import {
  addMonths,
  applyInspectionChange,
  checkPointsFor,
  closingError,
  computeDueRows,
  DEFAULT_INSPECTION_TYPES,
  defectDescription,
  deviceResult,
  INSPECTION_MAX_IMAGES,
  INSPECTION_MAX_IMAGE_BYTES,
  inspectionImagePath,
  sanitizeInspectionImages,
  sanitizeInspectionTypes,
  inspectorsOf,
  startInspection,
  type Inspection,
  type InspectionChange,
  type InspectionType,
} from './atemschutzInspection';

const MONTHLY: InspectionType = {
  id: 'monat',
  name: 'Monatsprüfung',
  intervalMonths: 1,
  active: true,
  checks: {
    maske: [
      { id: 'sicht', label: 'Sichtprüfung' },
      { id: 'dicht', label: 'Dichtheit', unit: 'mbar' },
    ],
  },
};

const MASK: AtemschutzGeraet = {
  id: 'm1',
  typ: 'maske',
  bezeichnung: 'Vollmaske',
  feuerwehr: 'Musterdorf',
  inventarNr: 'MU-1',
  active: true,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
};

const ACTOR = { userId: 'u1', userName: 'Max Muster', now: '2026-12-22T10:00:00.000Z' };

const CONTEXT = { groupId: 'ffnd', id: 'p1', type: MONTHLY, geraet: MASK };
const apply = (start: Inspection, ...changes: InspectionChange[]) =>
  changes.reduce((state, change) => applyInspectionChange(state, change, CONTEXT), start);

const started = (date = '2026-12-22') =>
  apply(startInspection(MONTHLY, date, ACTOR), { kind: 'addDevice', geraetId: 'm1' });
const rate = (
  pointId: string,
  result: 'ok' | 'defect' | 'na' | null,
  inspectorName = 'Max Muster',
): InspectionChange => ({ kind: 'rate', geraetId: 'm1', pointId, result, inspectorName });

function inspection(date: string, passed: boolean, over: Partial<Inspection> = {}): Inspection {
  const base = started(date);
  return {
    ...base,
    status: 'closed',
    id: `${date}-${passed}`,
    devices: [{ ...base.devices[0], passed }],
    passed,
    ...over,
  };
}

describe('addMonths', () => {
  it('clamps to the end of a shorter month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-12-22', 1)).toBe('2027-01-22');
    expect(addMonths('2024-02-29', 60)).toBe('2029-02-28');
  });
});

describe('applyInspectionChange', () => {
  it('copies label and check points when a device is added', () => {
    const doc = started();
    expect(doc).toMatchObject({ status: 'open', typeName: 'Monatsprüfung', createdBy: 'u1' });
    expect(doc.devices).toHaveLength(1);
    expect(doc.devices[0].label).toContain('MU-1');
    expect(doc.devices[0].points).toEqual([
      { id: 'sicht', label: 'Sichtprüfung' },
      { id: 'dicht', label: 'Dichtheit', unit: 'mbar' },
    ]);
  });

  it('keeps the ratings when a second person scans the same device', () => {
    const rated = apply(started(), rate('sicht', 'ok'));
    expect(apply(rated, { kind: 'addDevice', geraetId: 'm1' })).toBe(rated);
  });

  it('merges the work of two people on one device and records both names', () => {
    const doc = apply(
      started(),
      rate('sicht', 'ok', ' Max Muster '),
      { kind: 'value', geraetId: 'm1', pointId: 'dicht', value: 3, inspectorName: 'Eva Beispiel' },
      rate('dicht', 'ok', 'Eva Beispiel'),
    );
    expect(doc.devices[0]).toMatchObject({
      passed: true,
      inspectorNames: ['Max Muster', 'Eva Beispiel'],
      points: [{ result: 'ok' }, { result: 'ok', value: 3 }],
    });
    expect(inspectorsOf(doc)).toEqual(['Max Muster', 'Eva Beispiel']);
  });

  it('sets only the open points to ok', () => {
    const doc = apply(started(), rate('dicht', 'defect'), {
      kind: 'rateOpenOk',
      geraetId: 'm1',
      inspectorName: 'Max Muster',
    });
    expect(doc.devices[0].points.map((p) => p.result)).toEqual(['ok', 'defect']);
    expect(deviceResult(doc.devices[0])).toBe('defect');
    expect(doc.devices[0].passed).toBe(false);
  });

  it('removes the inspector together with the last rating', () => {
    const doc = apply(started(), rate('sicht', 'ok'), rate('sicht', null));
    expect(doc.devices[0].inspectorNames).toBeUndefined();
    expect(doc.devices[0].points[0]).toEqual({ id: 'sicht', label: 'Sichtprüfung' });
  });

  it('changes remark and photos of the device or of the inspection', () => {
    const path = inspectionImagePath('ffnd', 'p1', 'a.jpg');
    const doc = apply(
      started(),
      { kind: 'remark', remark: ' Nach Übung ' },
      { kind: 'remark', geraetId: 'm1', remark: 'Kratzer' },
      { kind: 'addImage', geraetId: 'm1', path },
    );
    expect(doc.remark).toBe('Nach Übung');
    expect(doc.devices[0]).toMatchObject({ remark: 'Kratzer', images: [path] });
    const cleared = apply(
      doc,
      { kind: 'remark', remark: '' },
      { kind: 'removeImage', geraetId: 'm1', path },
    );
    // Firestore rejects undefined, the field has to be gone.
    expect('remark' in cleared).toBe(false);
    expect(cleared.devices[0].images).toEqual([]);
  });

  it('rejects what does not belong to the inspection', () => {
    const doc = started();
    expect(() => apply(doc, rate('sicht', 'ok', ' '))).toThrow('inspectorMissing');
    expect(() => apply(doc, rate('sicht', 'x' as 'ok'))).toThrow('saveFailed');
    expect(() => apply(doc, { ...rate('sicht', 'ok'), geraetId: 'x' } as InspectionChange)).toThrow(
      'deviceGone',
    );
    expect(() => apply(doc, { kind: 'addDevice', geraetId: 'x' })).toThrow('geraetNotFound');
    expect(() => apply(doc, { kind: 'addImage', path: 'bugReports/x/a.png' })).toThrow(
      'saveFailed',
    );
    expect(() => apply(doc, { kind: 'date', date: '2026-02-30' })).toThrow('dateInvalid');
    expect(() => apply(doc, { kind: 'other' } as unknown as InspectionChange)).toThrow(
      'saveFailed',
    );
  });
});

describe('closingError', () => {
  const today = '2026-12-22';

  it('accepts a complete inspection, also with a defect', () => {
    expect(closingError(apply(started(), rate('sicht', 'ok'), rate('dicht', 'defect')), today)).toBe(
      undefined,
    );
  });

  it('names what is missing', () => {
    expect(closingError(startInspection(MONTHLY, today, ACTOR), today)).toBe('devicesMissing');
    // A defect does not finish a device: the other points are still open.
    expect(closingError(apply(started(), rate('sicht', 'defect')), today)).toBe('pointsIncomplete');
    expect(closingError(started('2026-12-23'), today)).toBe('dateInFuture');
    expect(closingError(apply(started(), rate('sicht', 'na'), rate('dicht', 'na')), today)).toBe(
      'nothingInspected',
    );
  });
});

describe('defectDescription', () => {
  it('describes the failed points of a defect', () => {
    const doc = apply(
      started(),
      rate('dicht', 'defect'),
      { kind: 'value', geraetId: 'm1', pointId: 'dicht', value: 12.5, inspectorName: 'X' },
      { kind: 'remark', geraetId: 'm1', remark: 'Dichtlippe rissig' },
    );
    expect(defectDescription(doc, doc.devices[0])).toBe(
      'Monatsprüfung 22.12.2026: Dichtheit (12,5 mbar) – Dichtlippe rissig',
    );
  });
});

describe('computeDueRows', () => {
  const rows = (inspections: Inspection[], today = '2026-12-22') =>
    computeDueRows([MASK], [MONTHLY], inspections, today);

  it('reports a device without any inspection as never inspected', () => {
    expect(rows([])).toMatchObject([{ status: 'never' }]);
  });

  it('counts from the last passed inspection', () => {
    expect(rows([inspection('2026-12-01', true)])).toMatchObject([
      { status: 'ok', nextDue: '2027-01-01', lastPassed: '2026-12-01' },
    ]);
    expect(rows([inspection('2026-11-24', true)])[0].status).toBe('due');
    // Due today is not overdue yet.
    expect(rows([inspection('2026-11-22', true)])[0].status).toBe('due');
    expect(rows([inspection('2026-11-21', true)])[0].status).toBe('overdue');
  });

  it('keeps a failed device open until it passes again', () => {
    const failed = inspection('2026-12-10', false);
    expect(rows([inspection('2026-12-01', true), failed])[0]).toMatchObject({
      status: 'defect',
      lastDate: '2026-12-10',
      lastPassed: '2026-12-01',
    });
    expect(rows([failed, inspection('2026-12-15', true)])[0].status).toBe('ok');
  });

  it('orders two inspections of one day by their creation', () => {
    const failed = inspection('2026-12-10', false, { createdAt: '2026-12-10T08:00:00Z' });
    const passed = inspection('2026-12-10', true, { createdAt: '2026-12-10T09:00:00Z' });
    expect(rows([passed, failed])[0].status).toBe('ok');
  });

  it('does not count an inspection that is still open', () => {
    expect(rows([inspection('2026-12-01', true, { status: 'open' })])[0].status).toBe('never');
  });

  it('ignores deleted inspections, retired devices and types without an interval', () => {
    expect(rows([inspection('2026-12-01', true, { deleted: true })])[0].status).toBe('never');
    expect(computeDueRows([{ ...MASK, active: false }], [MONTHLY], [], '2026-12-22')).toEqual([]);
    expect(
      computeDueRows([MASK], [{ ...MONTHLY, intervalMonths: undefined }], [], '2026-12-22'),
    ).toEqual([]);
  });

  it('sorts the most urgent rows first', () => {
    const second = { ...MASK, id: 'm2', inventarNr: 'MU-2' };
    const result = computeDueRows(
      [second, MASK],
      [MONTHLY],
      [inspection('2026-11-01', true)],
      '2026-12-22',
    );
    expect(result.map((r) => [r.geraet.id, r.status])).toEqual([
      ['m1', 'overdue'],
      ['m2', 'never'],
    ]);
  });
});

describe('optional device types', () => {
  const MIXED: InspectionType = {
    id: 'mixed',
    name: 'Monatsprüfung',
    intervalMonths: 1,
    active: true,
    checks: { maske: [{ id: 'sicht', label: 'Sichtprüfung' }] },
    optional: ['maske'],
  };

  it('can be inspected but never become due', () => {
    expect(checkPointsFor(MIXED, MASK)).toHaveLength(1);
    expect(computeDueRows([MASK], [MIXED], [], '2026-12-22')).toEqual([]);
  });

  it('are kept only for device types with check points', () => {
    expect(sanitizeInspectionTypes([{ ...MIXED, optional: ['maske', 'flasche'] }])).toEqual([MIXED]);
  });

  it('let apparatus, mask and cylinder go into one monthly and yearly inspection', () => {
    for (const id of ['monat', 'gebrauch', 'jahr']) {
      const type = DEFAULT_INSPECTION_TYPES.find((entry) => entry.id === id);
      for (const typ of ['pressluftatmer', 'maske', 'flasche'] as const) {
        expect(checkPointsFor(type, { typ, bezeichnung: 'x' }), `${id}/${typ}`).not.toEqual([]);
      }
    }
  });
});

describe('cylinder material', () => {
  const cylinder = (over: Partial<AtemschutzGeraet>): AtemschutzGeraet => ({
    ...MASK,
    id: 'f1',
    typ: 'flasche',
    bezeichnung: 'Atemluftflasche 6 l',
    ...over,
  });
  const pressureTests = (geraet: AtemschutzGeraet) =>
    computeDueRows([geraet], DEFAULT_INSPECTION_TYPES, [], '2026-12-22')
      .filter((row) => row.type.id.startsWith('flaschendruck'))
      .map((row) => row.type.intervalMonths);

  it('gives steel cylinders ten years and composite cylinders five', () => {
    expect(pressureTests(cylinder({ material: 'Stahl' }))).toEqual([120]);
    expect(pressureTests(cylinder({ bezeichnung: 'Stahlflasche 6 l' }))).toEqual([120]);
    expect(pressureTests(cylinder({ material: 'CFK' }))).toEqual([60]);
    expect(pressureTests(cylinder({ material: 'Composite' }))).toEqual([60]);
  });

  it('uses the shorter interval when the material is unknown', () => {
    expect(pressureTests(cylinder({}))).toEqual([60]);
  });

  it('rejects a cylinder in the pressure test of the other material', () => {
    const type = DEFAULT_INSPECTION_TYPES.find((e) => e.id === 'flaschendruck') as InspectionType;
    expect(() =>
      applyInspectionChange(
        startInspection(type, '2026-12-22', ACTOR),
        { kind: 'addDevice', geraetId: 'f1' },
        { ...CONTEXT, type, geraet: cylinder({ material: 'Stahl' }) },
      ),
    ).toThrow('deviceTypeNotCovered');
  });

  it('ignores empty words', () => {
    const type = { ...MONTHLY, only: ' Vollmaske , ', except: ' , ' };
    expect(computeDueRows([MASK], [type], [], '2026-12-22')).toHaveLength(1);
  });
});

describe('sanitizeInspectionTypes', () => {
  it('accepts the defaults unchanged', () => {
    expect(sanitizeInspectionTypes(DEFAULT_INSPECTION_TYPES)).toEqual(DEFAULT_INSPECTION_TYPES);
  });

  it('prints: the PDF font has no minus sign U+2212', () => {
    expect(JSON.stringify(DEFAULT_INSPECTION_TYPES)).not.toContain('\u2212');
  });

  it('drops empty points and rejects unusable types', () => {
    const [type] = sanitizeInspectionTypes([
      { ...MONTHLY, checks: { maske: [{ id: 'a', label: ' Sicht ' }, { id: 'b', label: ' ' }] } },
    ]);
    expect(type.checks.maske).toEqual([{ id: 'a', label: 'Sicht' }]);
    expect(() => sanitizeInspectionTypes([{ ...MONTHLY, name: ' ' }])).toThrow('typeNameMissing');
    expect(() => sanitizeInspectionTypes([{ ...MONTHLY, checks: {} }])).toThrow('typeWithoutPoints');
    expect(() => sanitizeInspectionTypes([{ ...MONTHLY, intervalMonths: 0 }])).toThrow(
      'intervalInvalid',
    );
    expect(() => sanitizeInspectionTypes([MONTHLY, MONTHLY])).toThrow('typeDuplicate');
  });
});

describe('inspection photos', () => {
  it('keeps only files of this inspection', () => {
    const own = inspectionImagePath('ffnd', 'p1', 'a.jpg');
    expect(own).toBe('groups/ffnd/atemschutzPruefung/p1/a.jpg');
    expect(
      sanitizeInspectionImages(
        [own, own, 'groups/other/atemschutzPruefung/p1/a.jpg', `${own}/../../x`, 5],
        'ffnd',
        'p1',
      ),
    ).toEqual([own]);
    const many = Array.from({ length: 20 }, (_, i) => inspectionImagePath('ffnd', 'p1', `${i}.jpg`));
    expect(sanitizeInspectionImages(many, 'ffnd', 'p1')).toHaveLength(INSPECTION_MAX_IMAGES);
  });

  it('mirrors the size limit of storage.rules', () => {
    const rules = readFileSync(path.join(process.cwd(), 'storage.rules'), 'utf8');
    const block = rules.slice(rules.indexOf('/atemschutzPruefung/{'));
    const limit = /size < (\d+) \* 1024 \* 1024/.exec(block)?.[1];
    expect(Number(limit) * 1024 * 1024).toBe(INSPECTION_MAX_IMAGE_BYTES);
  });
});
