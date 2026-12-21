import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';
import type { FirecallExport } from '../../common/firecallBackup';
import { buildArchiveReport } from './archiveReportModel';
import { renderArchivePdf, verifyArchivePdf } from './renderArchivePdf';

/** Ziele aller Link-Annotationen im PDF. */
async function linkUris(pdf: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(pdf);
  const uris: string[] = [];
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    for (let i = 0; i < (annots?.size() ?? 0); i += 1) {
      const action = annots!.lookup(i, PDFDict).lookupMaybe(PDFName.of('A'), PDFDict);
      const uri = action?.lookupMaybe(PDFName.of('URI'), PDFString, PDFHexString);
      if (uri) uris.push(uri.decodeText());
    }
  }
  return uris;
}

function sampleBackup(diaryCount = 3): FirecallExport {
  return {
    id: 'fc1',
    name: 'Brand Musterstraße',
    date: '2026-03-01T10:00:00Z',
    group: 'g1',
    description: 'Wohnhausbrand im Erdgeschoß',
    sybosEinsatzablauf: 'Erkundung, Innenangriff mit zwei Trupps, Nachlöscharbeiten.',
    backupVersion: 2,
    items: [
      {
        id: 'v1',
        type: 'vehicle',
        name: 'TLFA 4000',
        fw: 'Musterdorf',
        lat: 47.9,
        lng: 16.8,
      } as never,
      {
        id: 'm1',
        type: 'marker',
        name: 'Gasabsperrung Keller',
        beschreibung: 'Haupthahn zu',
        lat: 47.91,
        lng: 16.81,
      },
      { id: 'x1', type: 'unbekannterTyp', name: 'Neuer Elementtyp', lat: 47.92, lng: 16.82 },
      ...Array.from({ length: diaryCount }, (_, i) => ({
        id: `d${i}`,
        type: 'diary',
        name: `Lagemeldung Nummer ${i + 1} an die Bezirksalarmzentrale`,
        nummer: i + 1,
        datum: `2026-03-01T10:${String(i % 60).padStart(2, '0')}:00Z`,
      })),
      { id: 'gb1', type: 'gb', name: 'Anforderung Drehleiter', datum: '2026-03-01T10:05:00Z' },
      { id: 'del', type: 'marker', name: 'Irrtümlich gesetzt', deleted: true },
    ],
    chat: [
      {
        id: 'c1',
        uid: 'u',
        name: 'Maxi Muster',
        message: 'Wasserversorgung über Hydrant H12 steht 👍',
        timestamp: '2026-03-01T10:10:00Z',
      },
    ],
    layers: [{ id: 'l1', type: 'layer', name: 'Messpunkte' }],
    history: [
      {
        id: 'h1',
        description: 'Lage um 10:30',
        createdAt: '2026-03-01T10:30:00Z',
        snapshotItems: [],
      },
    ],
    locations: [
      {
        id: 'loc1',
        name: 'Hauptgebäude',
        street: 'Musterstraße',
        number: '1',
        city: 'Musterdorf',
        status: 'in arbeit',
        description: '',
        info: '',
      } as never,
    ],
    kostenersatz: [],
    auditlog: [],
    crew: [
      {
        id: 'cr1',
        recipientId: 'r',
        name: 'Erika Beispiel',
        vehicleId: 'v1',
        vehicleName: 'TLFA 4000',
        funktion: 'Maschinist',
      },
    ],
    geraetEinsatz: [
      {
        id: 'ge1',
        groupId: 'g1',
        geraetId: 'x',
        geraetName: 'Ölbindemittel Sack',
        art: 'verbrauch',
        menge: 3,
        zeitpunkt: '2026-03-01T11:00:00Z',
      } as never,
    ],
  };
}

const ctx = { generatedAt: '2026-12-19T10:00:00Z', generatedBy: 'admin@example.com' };

describe('Archivbericht als PDF', () => {
  it('enthält jeden Datensatz der Sicherung — geprüft am Text des PDFs', async () => {
    const report = buildArchiveReport(sampleBackup(), ctx);
    const pdf = await renderArchivePdf(report, { footer: 'Test' });

    expect(await verifyArchivePdf(pdf, report)).toEqual([]);
    // Stichproben: auch ein unbekannter Elementtyp und gelöschte Elemente
    const texts = report.required.map((r) => r.text);
    expect(texts).toContain('Neuer Elementtyp');
    expect(texts).toContain('Irrtümlich gesetzt');
    expect(texts).toContain('Ölbindemittel Sack');
    expect(texts.some((t) => t.startsWith('Wasserversorgung über Hydrant H12'))).toBe(true);
  }, 60_000);

  it('shows the description of a vehicle whose short name is not its check text', async () => {
    const backup = sampleBackup(0);
    backup.items.push({
      id: 'v2',
      type: 'vehicle',
      name: 'VF',
      beschreibung: 'Versorgung Einsatzuniformen',
      fw: 'Musterdorf',
    } as never);
    const report = buildArchiveReport(backup, ctx);
    const pdf = await renderArchivePdf(report, { footer: 'Test' });

    expect(report.required).toContainEqual({
      section: 'Einsatzmittel',
      text: 'Versorgung Einsatzuniformen',
    });
    expect(await verifyArchivePdf(pdf, report)).toEqual([]);
  }, 60_000);

  it('meldet eine Angabe, die im PDF fehlt', async () => {
    const report = buildArchiveReport(sampleBackup(), ctx);
    const pdf = await renderArchivePdf(report, { footer: 'Test' });

    const problems = await verifyArchivePdf(pdf, {
      ...report,
      required: [...report.required, { section: 'Test', text: 'Steht nirgends im Bericht' }],
    });
    expect(problems).toEqual(['PDF: „Steht nirgends im Bericht" (Test) fehlt']);
  }, 60_000);

  it('bleibt bei Tabellen über mehrere Teildokumente vollständig', async () => {
    const report = buildArchiveReport(sampleBackup(45), ctx);
    const pdf = await renderArchivePdf(report, { footer: 'Test', rowsPerDocument: 10 });

    expect(await verifyArchivePdf(pdf, report)).toEqual([]);
  }, 60_000);

  it('verlinkt Anhänge auf ihre Datei im Drive', async () => {
    const backup = sampleBackup();
    const attachment = {
      name: 'lageplan.pdf',
      mimeType: 'application/pdf',
      data: '',
      originalUrl: 'gs://b/lageplan.pdf',
    };
    backup.firecallAttachments = [attachment];
    const report = buildArchiveReport(backup, {
      ...ctx,
      attachmentUrl: (a) =>
        a === attachment ? 'https://drive.google.com/file/d/abc/view' : undefined,
    });
    const pdf = await renderArchivePdf(report, { footer: 'Test', rowsPerDocument: 10 });

    expect(await verifyArchivePdf(pdf, report)).toEqual([]);
    // Der Link steht als URI-Annotation im PDF
    expect(await linkUris(pdf)).toContain('https://drive.google.com/file/d/abc/view');
  }, 60_000);
});
