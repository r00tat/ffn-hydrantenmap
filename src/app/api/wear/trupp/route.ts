import { NextRequest, NextResponse } from 'next/server';
import { parseWidgetActionRequest } from '../../../../common/widgetAction';
import { runTruppAction } from '../../../../server/atemschutz/truppAction';
import userRequired from '../../../../server/auth/userRequired';
import { verifyUserAuthorizedForFirecall } from '../../../../server/auth/verifyUserAuthorizedForFirecall';
import { wearErrorResponse } from '../errorResponse';

/** Breathing apparatus action of the watch while the page on the phone sleeps. */
export async function POST(req: NextRequest) {
  try {
    const user = await userRequired(req);
    const request = parseWidgetActionRequest(await req.json().catch(() => undefined));
    if (!request || request.type !== 'atemschutz' || request.action === 'anlegen') {
      return NextResponse.json({ error: 'invalid request' }, { status: 400 });
    }
    await verifyUserAuthorizedForFirecall(user, request.firecallId, { requireWrite: true });
    const message = await runTruppAction(request, { uid: user.uid, email: user.email });
    return NextResponse.json({ message });
  } catch (err) {
    return wearErrorResponse(err);
  }
}
