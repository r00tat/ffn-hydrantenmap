/**
 * Data model of the year report — pure, without react-pdf and Firestore.
 *
 * Two tables in the layout of the filling log: first what an auditor asks for
 * ("was every device inspected?"), then the proof by date.
 */

import { geraetLabel, type AtemschutzGeraet } from '../../common/atemschutz';
import {
  checkPointsFor,
  defectSummary,
  formatDay,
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
): [FuellprotokollExportModel, FuellprotokollExportModel] {
  const inspections = [...input.inspections].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
  );

  // Columns: the configured types plus those that only exist in the proofs.
  const typeNames = new Map(input.types.filter((e) => e.active).map((e) => [e.id, e.name]));
  const hits = new Map<string, Hit[]>();
  const devices = new Map<string, Pick<InspectedDevice, 'label' | 'typ'>>();
  for (const geraet of input.geraete) {
    const covered = input.types.some((e) => e.active && checkPointsFor(e, geraet.typ).length > 0);
    if (geraet.active !== false && covered) {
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

  const overviewRows = [...devices.entries()]
    .sort(
      ([, a], [, b]) =>
        a.typ.localeCompare(b.typ) || a.label.localeCompare(b.label, 'de', { numeric: true }),
    )
    .map(([geraetId, device]): FuellprotokollRow => {
      let defect = false;
      const cells = [...typeNames.keys()].map((typeId) => {
        const list = hits.get(`${typeId}/${geraetId}`);
        const last = list?.at(-1);
        if (!list || !last) return '–';
        if (!last.passed) defect = true;
        return t(last.passed ? 'pruefung.export.cellOk' : 'pruefung.export.cellDefect', {
          count: list.length,
          date: formatDay(last.date),
        });
      });
      return {
        cells: [device.label, t(`typ.${device.typ}`), ...cells],
        ...(defect ? { mangel: true } : {}),
      };
    });

  const logRows = inspections.flatMap((inspection) =>
    inspection.devices.map(
      (device): FuellprotokollRow => ({
        cells: [
          formatDay(inspection.date),
          inspection.typeName,
          device.label,
          t(`typ.${device.typ}`),
          inspection.inspectorName,
          t(device.passed ? 'pruefung.result.ok' : 'pruefung.result.defect'),
          device.passed ? (device.remark ?? '') : defectSummary(device),
        ],
        ...(device.passed ? {} : { mangel: true }),
      }),
    ),
  );

  const typeWidth = 60 / Math.max(1, typeNames.size);
  return [
    {
      title: `${t('pruefung.export.yearTitle', { year: String(input.year) })} — ${input.groupName}`,
      period: t('pruefung.export.overview'),
      columns: [
        { key: 'device', label: t('pruefung.device'), width: 28 },
        { key: 'typ', label: t('admin.filterTyp'), width: 12 },
        ...[...typeNames].map(([key, label]) => ({ key, label, width: typeWidth })),
      ],
      rows: overviewRows,
      summary,
      footer,
      ...(overviewRows.length === 0 ? { emptyText: t('pruefung.empty') } : {}),
    },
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
