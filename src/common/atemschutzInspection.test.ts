import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AtemschutzGeraet } from './atemschutz';
import {
  addMonths,
  buildInspection,
  computeDueRows,
  DEFAULT_INSPECTION_TYPES,
  defectDescription,
  deviceResult,
  emptyInspectedDevice,
  INSPECTION_MAX_IMAGES,
  INSPECTION_MAX_IMAGE_BYTES,
  inspectionImagePath,
  sanitizeInspectionImages,
  sanitizeInspectionTypes,
  setOpenPointsOk,
  validateInspectionInput,
  type Inspection,
  type InspectionInput,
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

function input(over: Partial<InspectionInput> = {}): InspectionInput {
  return {
    typeId: 'monat',
    date: '2026-12-22',
    inspectorName: ' Max Muster ',
    devices: [
      {
        geraetId: 'm1',
        points: [
          { id: 'sicht', result: 'ok' },
          { id: 'dicht', result: 'ok', value: 3 },
        ],
      },
    ],
    ...over,
  };
}

const build = (over: Partial<InspectionInput> = {}) =>
  buildInspection(input(over), {
    id: 'p1',
    groupId: 'ffnd',
    type: MONTHLY,
    geraete: new Map([['m1', MASK]]),
    actor: ACTOR,
  });

function inspection(date: string, passed: boolean, over: Partial<Inspection> = {}): Inspection {
  const base = build({ date });
  return {
    ...base,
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

describe('validateInspectionInput', () => {
  it('accepts a complete inspection', () => {
    expect(validateInspectionInput(input(), '2026-12-22')).toEqual([]);
  });

  it('requires an inspector, a device and a real date that is not in the future', () => {
    expect(
      validateInspectionInput(
        input({ inspectorName: ' ', devices: [], date: '2026-02-30' }),
        '2026-12-22',
      ),
    ).toEqual(['inspectorMissing', 'devicesMissing', 'dateInvalid']);
    expect(validateInspectionInput(input({ date: '2026-12-24' }), '2026-12-22')).toEqual([
      'dateInFuture',
    ]);
  });

  it('rejects a device that is listed twice', () => {
    const device = input().devices[0];
    expect(
      validateInspectionInput(input({ devices: [device, device] }), '2026-12-22'),
    ).toEqual(['deviceDuplicate']);
  });
});

describe('buildInspection', () => {
  it('copies labels and units from the inspection type and the device', () => {
    const doc = build();
    expect(doc).toMatchObject({
      typeName: 'Monatsprüfung',
      inspectorName: 'Max Muster',
      passed: true,
      createdBy: 'u1',
      deleted: false,
    });
    expect(doc.devices[0].label).toContain('MU-1');
    expect(doc.devices[0].points).toEqual([
      { id: 'sicht', label: 'Sichtprüfung', result: 'ok' },
      { id: 'dicht', label: 'Dichtheit', unit: 'mbar', result: 'ok', value: 3 },
    ]);
  });

  it('fails the inspection when a single point is a defect', () => {
    const doc = build({
      devices: [
        {
          geraetId: 'm1',
          points: [
            { id: 'sicht', result: 'ok' },
            { id: 'dicht', result: 'defect', value: 12 },
          ],
        },
      ],
    });
    expect(doc.passed).toBe(false);
    expect(doc.devices[0].passed).toBe(false);
  });

  it('rejects missing results, unknown devices and device types without check points', () => {
    expect(() =>
      build({ devices: [{ geraetId: 'm1', points: [{ id: 'sicht', result: 'ok' }] }] }),
    ).toThrow('pointsIncomplete');
    expect(() => build({ devices: [{ geraetId: 'x', points: [] }] })).toThrow('geraetNotFound');
    expect(() =>
      buildInspection(input(), {
        id: 'p1',
        groupId: 'ffnd',
        type: { ...MONTHLY, checks: {} },
        geraete: new Map([['m1', MASK]]),
        actor: ACTOR,
      }),
    ).toThrow('deviceTypeNotCovered');
  });

  it('does not count a device as passed when every point is not applicable', () => {
    expect(() =>
      build({
        devices: [
          {
            geraetId: 'm1',
            points: [
              { id: 'sicht', result: 'na' },
              { id: 'dicht', result: 'na' },
            ],
          },
        ],
      }),
    ).toThrow('nothingInspected');
  });

  it('keeps creator, snapshot and defect link when an inspection is edited', () => {
    const previous = build();
    previous.createdBy = 'other';
    previous.devices[0].mangelId = 'mg1';
    const doc = buildInspection(input({ remark: 'neu' }), {
      id: 'p1',
      groupId: 'ffnd',
      // The configuration changed in the meantime, the proof must not.
      type: { ...MONTHLY, name: 'Umbenannt', checks: {} },
      geraete: new Map(),
      actor: ACTOR,
      previous,
    });
    expect(doc.createdBy).toBe('other');
    expect(doc.typeName).toBe('Monatsprüfung');
    expect(doc.devices[0].label).toBe(previous.devices[0].label);
    expect(doc.devices[0].mangelId).toBe('mg1');
    expect(doc.remark).toBe('neu');
  });
});

describe('form helpers', () => {
  it('sets only open points to ok', () => {
    const device = emptyInspectedDevice(MASK, MONTHLY);
    expect(deviceResult(device)).toBe('open');
    device.points[1].result = 'defect';
    const filled = setOpenPointsOk(device);
    expect(filled.points.map((p) => p.result)).toEqual(['ok', 'defect']);
    expect(deviceResult(filled)).toBe('defect');
  });

  it('describes the failed points of a defect', () => {
    const doc = build({
      devices: [
        {
          geraetId: 'm1',
          remark: 'Dichtlippe rissig',
          points: [
            { id: 'sicht', result: 'ok' },
            { id: 'dicht', result: 'defect', value: 12.5 },
          ],
        },
      ],
    });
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
    expect(() =>
      buildInspection(
        input({ devices: [{ geraetId: 'f1', points: [{ id: 'druckpruefung', result: 'ok' }] }] }),
        {
          id: 'p1',
          groupId: 'ffnd',
          type: DEFAULT_INSPECTION_TYPES.find((e) => e.id === 'flaschendruck') as InspectionType,
          geraete: new Map([['f1', cylinder({ material: 'Stahl' })]]),
          actor: ACTOR,
        },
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
