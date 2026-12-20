/**
 * Rendert den Archivbericht und prüft ihn.
 *
 * In Teilen zu höchstens `ROWS_PER_DOCUMENT` Tabellenzeilen, zusammengefügt
 * mit pdf-lib — dieselbe Bauweise und derselbe Grund wie beim Fahrtenbuch
 * (`renderFahrtenbuchPdf.ts`): react-pdf hält ein ausgelegtes Dokument
 * komplett im Speicher, rund 0,3 bis 0,5 MB je Tabellenzeile. Ein großer
 * Einsatz mit Tagebuch, Chat und hunderten Elementen käme in einem Stück
 * über den Speicher des Dienstes.
 */
import 'server-only';

import { renderToBuffer } from '@react-pdf/renderer';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { indexPdf, type PdfjsLike } from '../../common/objektplan/pdfIndex';
import { withRenderSlot } from '../pdf/renderSlot';
import ArchivePdf, { FOOTER_FONT_SIZE, FOOTER_MARGIN, FOOTER_OFFSET } from './ArchivePdf';
import { chunkReportTables, type ArchiveReport } from './archiveReportModel';
import { verifyPdfText } from './archiveVerification';

export const ROWS_PER_DOCUMENT = 100;

export async function renderArchivePdf(
  report: ArchiveReport,
  options: { mapImage?: Buffer; footer: string; rowsPerDocument?: number },
): Promise<Uint8Array> {
  const chunks = chunkReportTables(report.tables, options.rowsPerDocument ?? ROWS_PER_DOCUMENT);
  if (chunks.length === 0) chunks.push([]);

  return withRenderSlot(async () => {
    const merged = await PDFDocument.create();
    merged.setTitle(report.title);
    merged.setLanguage('de');
    for (const [index, tables] of chunks.entries()) {
      const part = await PDFDocument.load(
        await renderToBuffer(
          ArchivePdf({
            report,
            tables,
            withHeader: index === 0,
            mapImage: index === 0 ? options.mapImage : undefined,
            footer: options.footer,
          }),
        ),
      );
      const pages = await merged.copyPages(part, part.getPageIndices());
      for (const page of pages) merged.addPage(page);
    }

    const font = await merged.embedFont(StandardFonts.Helvetica);
    const all = merged.getPages();
    all.forEach((page, i) => {
      const label = `Seite ${i + 1}/${all.length}`;
      page.drawText(label, {
        x: page.getWidth() - FOOTER_MARGIN - font.widthOfTextAtSize(label, FOOTER_FONT_SIZE),
        y: FOOTER_OFFSET + 2,
        size: FOOTER_FONT_SIZE,
        font,
        color: rgb(0.4, 0.4, 0.4),
      });
    });
    return merged.save();
  });
}

async function loadPdfjs(): Promise<PdfjsLike> {
  // Wie `server/objektplan/pdfjsNode.ts`: den Worker vorab laden, sonst fehlt
  // er im Standalone-Build.
  const g = globalThis as { pdfjsWorker?: unknown };
  g.pdfjsWorker ??= await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  return (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsLike;
}

/**
 * Liest den Text des fertigen PDFs zurück und sucht jede Pflichtangabe
 * darin. Leer heißt: Alles, was die Sicherung enthält und der Bericht zeigen
 * soll, steht auch wirklich im PDF.
 */
export async function verifyArchivePdf(pdf: Uint8Array, report: ArchiveReport): Promise<string[]> {
  const index = await indexPdf(pdf, loadPdfjs, Number.MAX_SAFE_INTEGER);
  if (index.seiten === 0) return ['PDF: keine Seiten'];
  return verifyPdfText(index.seitenText, report.required);
}
