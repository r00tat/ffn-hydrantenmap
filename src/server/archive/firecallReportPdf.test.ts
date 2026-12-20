import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { ArchiveReport } from './archiveReportModel';
import type { BackupSource, StoredDoc } from './firecallBackup';
import { renderFirecallReportPdf } from './firecallReportPdf';

const doc = (id: string, data: Record<string, unknown>): StoredDoc => ({ id, data });

function source(): BackupSource & { downloadFile: ReturnType<typeof vi.fn> } {
  const tree: Record<string, StoredDoc[]> = {
    item: [
      doc('m1', {
        type: 'marker',
        name: 'Gasabsperrung',
        lat: 47.9,
        lng: 16.8,
        attachments: ['gs://b/firecall/fc1/files/0b1c2d3e-4f50-4a61-8b72-9c8d7e6f5a4b-foto.jpg'],
      }),
    ],
    kostenersatz: [doc('k1', { recipient: { name: 'Muster GmbH' } })],
  };
  return {
    readFirecall: async () => ({ name: 'Brand Musterstraße', date: '2026-03-01T10:00:00Z' }),
    readCollection: async (path) => tree[path.join('/')] ?? [],
    countCollection: async (path) => tree[path.join('/')]?.length ?? 0,
    listSubcollections: async () => Object.keys(tree),
    downloadFile: vi.fn(async () => ({ data: Buffer.from('x') })),
  };
}

async function render(includeKostenersatz: boolean) {
  const src = source();
  let report: ArchiveReport | undefined;
  const result = await renderFirecallReportPdf('fc1', {
    source: src,
    renderMap: async () => undefined,
    renderPdf: async (r) => {
      report = r;
      return new Uint8Array([1]);
    },
    user: 'user@example.com',
    includeKostenersatz,
    now: () => new Date('2026-12-19T10:00:00Z'),
  });
  return { result, report: report!, src };
}

describe('renderFirecallReportPdf', () => {
  it('baut denselben Bericht wie das Archiv, als Export gekennzeichnet', async () => {
    const { result, report, src } = await render(true);
    expect(result.name).toBe('Brand Musterstraße');
    expect(report.facts.find((f) => f.label === 'Erstellt')?.value).toContain('user@example.com');
    expect(report.facts.some((f) => f.label === 'Archiviert')).toBe(false);
    expect(report.tables.some((t) => t.title === 'Kostenersatz')).toBe(true);
    // Anhänge nur mit Namen, ohne Download
    expect(src.downloadFile).not.toHaveBeenCalled();
    expect(report.tables.find((t) => t.title === 'Anhänge')?.rows[0][0]).toBe('foto.jpg');
  });

  it('lässt den Kostenersatz ohne Recht weg', async () => {
    const { report } = await render(false);
    expect(report.tables.some((t) => t.title === 'Kostenersatz')).toBe(false);
  });
});
