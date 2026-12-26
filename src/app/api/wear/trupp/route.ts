import { NextRequest, NextResponse } from 'next/server';
import { parseWidgetActionRequest } from '../../../../common/widgetAction';
import { runTruppAction } from '../../../../server/atemschutz/truppAction';
import userRequired from '../../../../server/auth/userRequired';
import { assertGroupFeature } from '../../../../server/groups/featureCheck';
import { verifyUserAuthorizedForFirecall } from '../../../../server/auth/verifyUserAuthorizedForFirecall';
import { wearErrorResponse } from '../errorResponse';

/** Breathing apparatus action of the watch while the page on the phone sleeps. */
export async function POST(req: NextRequest) {
  try {
    const user = await userRequired(req);
    const request = parseWidgetActionRequest(await req.json().catch(() => undefined));
    const creates = request?.action === 'anlegen';
    // Only the watch comes here, and it knows no names.
    if (!request || request.type !== 'atemschutz' || (creates && !request.values.quick)) {
      return NextResponse.json({ error: 'invalid request' }, { status: 400 });
    }
    const firecall = await verifyUserAuthorizedForFirecall(user, request.firecallId, { requireWrite: true });
    // Running teams go on without the module, new ones do not start.
    if (creates) await assertGroupFeature(firecall.group, 'atemschutz');
    const message = await runTruppAction(request, { uid: user.uid, email: user.email });
    return NextResponse.json({ message });
  } catch (err) {
    return wearErrorResponse(err);
  }
}
