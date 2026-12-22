import { describe, expect, it, vi } from 'vitest';
import { createTranslator } from 'next-intl';

vi.mock('server-only', () => ({}));

import messages from '../../../messages/de.json';
import type { AtemschutzGeraet } from '../../common/atemschutz';
import type { Inspection, InspectionType } from '../../common/atemschutzInspection';
import { TEST_INSPECTION_TYPES } from '../../test-utils/inspectionTypes';
import type { FuellprotokollTranslate } from './fuellprotokollExportModel';
import { buildInspectionYearExport } from './inspectionExportModel';
import { renderFuellprotokollPdf } from './renderFuellprotokollPdf';
import { renderInspectionPdf } from './renderInspectionPdf';

// The real catalog: a missing key would otherwise only show up on paper.
const translator = createTranslator({
  locale: 'de',
  messages,
  namespace: 'atemschutz',
  onError: (err) => {
    throw err;
  },
});
const t: FuellprotokollTranslate = (key, values) =>
  translator(key as Parameters<typeof translator>[0], values as never);

const mask = (id: string, active = true) =>
  ({ id, typ: 'maske', bezeichnung: 'Vollmaske', inventarNr: id, active }) as AtemschutzGeraet;

function inspection(date: string, passed: boolean, geraetId = 'MU-1'): Inspection {
  return {
    id: date,
    typeId: 'monat',
    typeName: 'Monatsprüfung',
    date,
    inspectorName: 'Max Muster',
    devices: [
      {
        geraetId,
        typ: 'maske',
        label: `${geraetId} Vollmaske`,
        passed,
        points: [
          { id: 'd', label: 'Dichtheit', unit: 'mbar', result: passed ? 'ok' : 'defect', value: 9 },
        ],
      },
    ],
    passed,
    deleted: false,
    createdAt: date,
    createdBy: 'u1',
    createdByName: 'Max Muster',
    updatedAt: date,
    updatedBy: 'u1',
  };
}

const build = (
  inspections: Inspection[],
  geraete = [mask('MU-1'), mask('MU-2')],
  types: InspectionType[] = TEST_INSPECTION_TYPES,
) =>
  buildInspectionYearExport(
    {
      year: 2026,
      inspections,
      geraete,
      types,
      groupName: 'FF Musterdorf',
      generatedOn: '2026-12-22',
      generatedBy: 'Max Muster',
    },
    t,
  );

describe('buildInspectionYearExport', () => {
  it('lists every device, also the ones that were never inspected', () => {
    const [overview] = build([inspection('2026-02-01', true), inspection('2026-01-01', false)]);
    expect(overview.columns.map((c) => c.label)).toContain('Jahresprüfung');
    expect(overview.rows[0].cells.slice(1)).toEqual(['2× · zuletzt 01.02.2026', '–']);
    expect(overview.rows[0].mangel).toBeUndefined();
    expect(overview.rows[1].cells.slice(1)).toEqual(['–', '–']);
  });

  it('prints one overview per device type and leaves inapplicable cells empty', () => {
    const cylinder = (id: string, material: string) =>
      ({ ...mask(id), typ: 'flasche', bezeichnung: 'Flasche', material }) as AtemschutzGeraet;
    const pressure = TEST_INSPECTION_TYPES[2];
    const models = build(
      [],
      [cylinder('F-1', 'CFK'), cylinder('F-2', 'Stahl'), mask('MU-1')],
      [
        TEST_INSPECTION_TYPES[0],
        { ...pressure, except: 'Stahl' },
        { ...pressure, id: 'stahl', name: 'Stahl-Druckprüfung', only: 'Stahl' },
      ],
    );
    expect(models.map((m) => m.columns.length)).toEqual([4, 2, 7]);
    expect(models[0].rows.map((r) => r.cells.slice(1))).toEqual([
      ['–', '–', ''],
      ['–', '', '–'],
    ]);
  });

  it('leaves out an inspection that is still open', () => {
    const [overview, log] = build([{ ...inspection('2026-02-01', true), status: 'open' }]);
    expect(overview.rows[0].cells.slice(1)).toEqual(['–', '–']);
    expect(log.rows).toEqual([]);
  });

  it('names the inspectors of each device', () => {
    const doc = inspection('2026-02-01', true);
    doc.devices[0].inspectorNames = ['Eva Beispiel', 'Max Muster'];
    const [, log] = build([doc]);
    expect(log.rows[0].cells).toContain('Eva Beispiel, Max Muster');
  });

  it('keeps a device that was retired during the year', () => {
    const [overview] = build([inspection('2026-01-01', true, 'MU-9')], [mask('MU-9', false)]);
    expect(overview.rows.map((r) => r.cells[0])).toEqual(['MU-9 Vollmaske']);
  });

  it('lists the inspections by date with the failed points', () => {
    const [, log] = build([inspection('2026-02-01', false), inspection('2026-01-01', true)]);
    expect(log.rows.map((r) => r.cells[0])).toEqual(['01.01.2026', '01.02.2026']);
    expect(log.rows[1]).toMatchObject({ mangel: true });
    expect(log.rows[1].cells.at(-1)).toBe('Dichtheit (9 mbar)');
    expect(log.summary).toBe('2 Prüfungen · 2 geprüfte Geräte · 1 mit Mangel');
  });
});

/** Text of each page, read back from the finished PDF. */
async function pageTexts(pdf: Uint8Array): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await pdfjs.getDocument({ data: new Uint8Array(pdf) }).promise;
  const texts: string[] = [];
  for (let page = 1; page <= document.numPages; page += 1) {
    const content = await (await document.getPage(page)).getTextContent();
    texts.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
  }
  return texts;
}

describe('rendered PDFs', () => {
  it('prints overview and log of the year one after the other', async () => {
    const pages = await pageTexts(
      await renderFuellprotokollPdf(build([inspection('2026-02-01', true)]), (p, n) => `S${p}/${n}`),
    );
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain('Atemschutz-Prüfungen 2026');
    expect(pages[0]).toContain('S1/2');
    expect(pages[1]).toContain('Prüfungen nach Datum');
  });

  it('prints a single inspection with a photo, value and signature', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const doc = { ...inspection('2026-02-01', false), images: ['p1', 'p2'] };
    const [page] = await pageTexts(
      await renderInspectionPdf({
        inspection: doc,
        sender: 'FF Musterdorf',
        photos: { byPath: new Map([['p1', { data: png, format: 'png' }]]), omitted: 1 },
        t,
      }),
    );
    expect(page).toContain('Prüfprotokoll Atemschutz');
    expect(page).toContain('9 mbar');
    expect(page).toContain('Unterschrift Max Muster');
    expect(page).toContain('1 Fotos sind im Ausdruck nicht enthalten.');
  });
});
