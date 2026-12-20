import { NextRequest, NextResponse } from 'next/server';
import { can } from '../../../../../common/permissions';
import { adminBackupSource } from '../../../../../server/archive/adminBackupSource';
import { driveFolderUrl } from '../../../../../server/archive/driveArchive';
import { renderFirecallReportPdf } from '../../../../../server/archive/firecallReportPdf';
import { renderArchivePdf } from '../../../../../server/archive/renderArchivePdf';
import { renderStaticMap } from '../../../../../server/archive/staticMap';
import { firestore } from '../../../../../server/firebase/admin';
import { actionUserRequired, userAuthorized } from '../../../../auth';

/** `filename*` trägt Umlaute, `filename` ist der ASCII-Rückfall. */
function contentDisposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * Einsatzbericht als PDF — der PDF-Export der Druckseite. Derselbe Bericht
 * wie im Drive-Archiv (docs/einsatz-archiv.md), damit es nur einen PDF-Export
 * gibt. Jeder, der den Einsatz sehen darf (auch Gäste), bekommt ihn; den
 * Kostenersatz nur mit `kostenersatz.use` in der Gruppe des Einsatzes, wie in
 * den Firestore-Regeln.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ firecallId: string }> },
) {
  const { firecallId } = await params;
  let firecall: Awaited<ReturnType<typeof userAuthorized>>;
  let session: Awaited<ReturnType<typeof actionUserRequired>>;
  try {
    session = await actionUserRequired();
    firecall = await userAuthorized(session, firecallId);
  } catch (err) {
    console.warn('firecall report denied', err);
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }

  try {
    const group = typeof firecall.group === 'string' ? firecall.group : '';
    const groupDoc = group ? await firestore.collection('groups').doc(group).get() : undefined;
    const { pdf, name } = await renderFirecallReportPdf(firecallId, {
      source: adminBackupSource(firecallId),
      renderMap: (features) => renderStaticMap(features),
      renderPdf: (report, options) => renderArchivePdf(report, options),
      user: session.user.email ?? '',
      groupName: (groupDoc?.data()?.name as string | undefined) ?? undefined,
      photoFolderUrl:
        typeof firecall.driveFolderId === 'string'
          ? driveFolderUrl(firecall.driveFolderId)
          : undefined,
      includeKostenersatz: !!group && can(session.user, group, 'kostenersatz.use'),
    });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': contentDisposition(`Einsatzbericht_${name}.pdf`),
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    console.error(`firecall report ${firecallId} failed`, err);
    return NextResponse.json({ error: 'report failed' }, { status: 500 });
  }
}
