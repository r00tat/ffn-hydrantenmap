import { NextRequest, NextResponse } from 'next/server';
import { isDynamicServerError } from 'next/dist/client/components/hooks-server-context';
import userRequired from '../../../../server/auth/userRequired';
import { StammdatenUnvollstaendigError } from '../../../../server/groups/requireStammdaten';
import {
  kostenersatzPdfFileName,
  loadKostenersatzCalculation,
  renderKostenersatzPdf,
} from '../../../../server/kostenersatz/renderKostenersatzPdf';
import { requireKostenersatzForFirecall } from './kostenersatzPdfAccess';

export async function GET(request: NextRequest) {
  try {
    // Check authentication
    const authData = await userRequired(request);

    // Get parameters from URL
    const { searchParams } = new URL(request.url);
    const firecallId = searchParams.get('firecallId');
    const calculationId = searchParams.get('calculationId');

    if (!firecallId || !calculationId) {
      return NextResponse.json(
        { error: 'Missing firecallId or calculationId' },
        { status: 400 }
      );
    }

    // Nur mit Kostenersatz-Recht in der Gruppe des Einsatzes: Die Berechnung
    // enthält Name, Anschrift und Kontaktdaten des Zahlungspflichtigen, die
    // weder über Einsätze/Gruppen hinweg noch für Gäste lesbar sein dürfen.
    const firecall = await requireKostenersatzForFirecall(
      authData.uid,
      firecallId
    );

    const calculation = await loadKostenersatzCalculation(firecallId, calculationId);
    if (!calculation) {
      return NextResponse.json(
        { error: 'Calculation not found' },
        { status: 404 }
      );
    }

    // Ohne Absender und Bankverbindung wirft das StammdatenUnvollstaendigError.
    const pdfBuffer = await renderKostenersatzPdf(firecall, calculation);
    const filename = kostenersatzPdfFileName(firecall, calculation);

    // Convert Buffer to Uint8Array for NextResponse
    const uint8Array = new Uint8Array(pdfBuffer);

    return new NextResponse(uint8Array, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (error: any) {
    if (isDynamicServerError(error)) {
      throw error;
    }
    // 409 und nicht 500: Der Server ist in Ordnung, es fehlen Stammdaten. Die
    // Oberfläche kann daraus einen Hinweis auf die Verwaltung machen.
    if (error instanceof StammdatenUnvollstaendigError) {
      return NextResponse.json(
        {
          error: 'stammdatenUnvollstaendig',
          luecken: error.luecken,
          groupId: error.groupId,
        },
        { status: 409 }
      );
    }
    console.error('Error generating PDF:', error);
    return NextResponse.json(
      { error: 'Failed to generate PDF', details: error.message },
      { status: error.status || 500 }
    );
  }
}
