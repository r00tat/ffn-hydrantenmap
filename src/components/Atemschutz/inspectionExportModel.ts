/**
 * Data model of the year report — pure, without react-pdf and Firestore.
 *
 * Tables in the layout of the filling log: first what an auditor asks for
 * ("was every device inspected?"), one per device type, then the proof by date.
 */

import {
  ATEMSCHUTZ_GERAET_TYPEN,
  geraetLabel,
  type AtemschutzGeraet,
  type AtemschutzGeraetTyp,
} from '../../common/atemschutz';
import {
  checkPointsFor,
  defectSummary,
  deviceInspectors,
  formatDay,
  isOpen,
  type InspectedDevice,
  type Inspection,
  type InspectionType,
} from '../../common/atemschutzInspection';
import type {
  FuellprotokollExportModel,
  FuellprotokollRow,
  FuellprotokollTranslate,
} from './fuellprotokollExportModel';

export interface InspectionYearExportInput {
  year: number;
  inspections: Inspection[];
  geraete: AtemschutzGeraet[];
  types: InspectionType[];
  groupName: string;
  /** Calendar day `YYYY-MM-DD`. */
  generatedOn: string;
  generatedBy?: string;
}

interface Hit {
  date: string;
  passed: boolean;
}

export function buildInspectionYearExport(
  input: InspectionYearExportInput,
  t: FuellprotokollTranslate,
): FuellprotokollExportModel[] {
  const inspections = input.inspections.filter((i) => !isOpen(i)).sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
  );

  // Columns: the configured types plus those that only exist in the proofs.
  const typeNames = new Map(input.types.filter((e) => e.active).map((e) => [e.id, e.name]));
  const hits = new Map<string, Hit[]>();
  const devices = new Map<string, Pick<InspectedDevice, 'label' | 'typ'>>();
  /** Inspection types that apply to a device; decides between "–" and an empty cell. */
  const covered = new Map<string, Set<string>>();
  for (const geraet of input.geraete) {
    const applicable = input.types.filter((e) => e.active && checkPointsFor(e, geraet).length > 0);
    if (geraet.active !== false && applicable.length > 0) {
      covered.set(geraet.id as string, new Set(applicable.map((e) => e.id)));
      devices.set(geraet.id as string, { label: geraetLabel(geraet), typ: geraet.typ });
    }
  }
  for (const inspection of inspections) {
    if (!typeNames.has(inspection.typeId)) typeNames.set(inspection.typeId, inspection.typeName);
    for (const device of inspection.devices) {
      // A device retired during the year still belongs to the year's proof.
      if (!devices.has(device.geraetId)) devices.set(device.geraetId, device);
      const key = `${inspection.typeId}/${device.geraetId}`;
      hits.set(key, [...(hits.get(key) ?? []), { date: inspection.date, passed: device.passed }]);
    }
  }

  const footer = input.generatedBy
    ? t('export.generatedBy', { date: formatDay(input.generatedOn), user: input.generatedBy })
    : t('export.generated', { date: formatDay(input.generatedOn) });
  const summary = t('pruefung.export.summary', {
    inspections: inspections.length,
    devices: inspections.reduce((sum, i) => sum + i.devices.length, 0),
    defects: inspections.reduce((sum, i) => sum + i.devices.filter((d) => !d.passed).length, 0),
  });

  const overview = (typ: AtemschutzGeraetTyp): FuellprotokollExportModel => {
    const listed = [...devices.entries()]
      .filter(([, device]) => device.typ === typ)
      .sort(([, a], [, b]) => a.label.localeCompare(b.label, 'de', { numeric: true }));
    const columns = [...typeNames].filter(([typeId]) =>
      listed.some(([id]) => covered.get(id)?.has(typeId) || hits.has(`${typeId}/${id}`)),
    );
    const rows = listed.map(([geraetId, device]): FuellprotokollRow => {
      let defect = false;
      const cells = columns.map(([typeId]) => {
        const list = hits.get(`${typeId}/${geraetId}`);
        const last = list?.at(-1);
        if (!list || !last) return covered.get(geraetId)?.has(typeId) ? '–' : '';
        if (!last.passed) defect = true;
        return t(last.passed ? 'pruefung.export.cellOk' : 'pruefung.export.cellDefect', {
          count: list.length,
          date: formatDay(last.date),
        });
      });
      return { cells: [device.label, ...cells], ...(defect ? { mangel: true } : {}) };
    });
    return {
      title: `${t('pruefung.export.yearTitle', { year: String(input.year) })} — ${input.groupName}`,
      period: `${t('pruefung.export.overview')}: ${t(`typ.${typ}`)}`,
      columns: [
        { key: 'device', label: t('pruefung.device'), width: 28 },
        ...columns.map(([key, label]) => ({
          key,
          label,
          width: 72 / Math.max(1, columns.length),
        })),
      ],
      rows,
      summary: t('pruefung.export.legend'),
      footer,
    };
  };

  const logRows = inspections.flatMap((inspection) =>
    inspection.devices.map(
      (device): FuellprotokollRow => ({
        cells: [
          formatDay(inspection.date),
          inspection.typeName,
          device.label,
          t(`typ.${device.typ}`),
          deviceInspectors(inspection, device).join(', '),
          t(device.passed ? 'pruefung.result.ok' : 'pruefung.result.defect'),
          device.passed ? (device.remark ?? '') : defectSummary(device),
        ],
        ...(device.passed ? {} : { mangel: true }),
      }),
    ),
  );

  const present = new Set([...devices.values()].map((device) => device.typ));
  return [
    ...ATEMSCHUTZ_GERAET_TYPEN.filter((typ) => present.has(typ)).map(overview),
    {
      title: t('pruefung.export.log'),
      period: String(input.year),
      columns: [
        { key: 'date', label: t('pruefung.date'), width: 9 },
        { key: 'type', label: t('pruefung.type'), width: 14 },
        { key: 'device', label: t('pruefung.device'), width: 22 },
        { key: 'typ', label: t('admin.filterTyp'), width: 11 },
        { key: 'inspector', label: t('pruefung.inspector'), width: 14 },
        { key: 'result', label: t('pruefung.resultLabel'), width: 8 },
        { key: 'remark', label: t('pruefung.export.defectsRemark'), width: 22 },
      ],
      rows: logRows,
      summary,
      footer,
      ...(logRows.length === 0 ? { emptyText: t('pruefung.empty') } : {}),
    },
  ];
}
