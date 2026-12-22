import 'server-only';

import { renderToBuffer } from '@react-pdf/renderer';
import { withRenderSlot } from '../../server/pdf/renderSlot';
import InspectionPdf, { type InspectionPdfProps } from './InspectionPdf';

export function renderInspectionPdf(props: InspectionPdfProps): Promise<Uint8Array> {
  return withRenderSlot(() => renderToBuffer(InspectionPdf(props)));
}
