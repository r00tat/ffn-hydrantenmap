import { downloadBlob } from '../firebase/download';
import type { InspectionPdfResult } from './inspectionActions';

/** Hands the PDF of a server action to the browser. */
export async function saveInspectionPdf({ pdfBase64, fileName }: InspectionPdfResult) {
  if (!pdfBase64 || !fileName) return;
  const bytes = Uint8Array.from(atob(pdfBase64), (c) => c.charCodeAt(0));
  await downloadBlob(new Blob([bytes], { type: 'application/pdf' }), fileName);
}
