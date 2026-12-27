import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import userRequired from '../../../../server/auth/userRequired';
import { verifyUserAuthorizedForFirecall } from '../../../../server/auth/verifyUserAuthorizedForFirecall';
import { loadAtemschutzWidgetState } from '../../../../server/widgets/atemschutzWidgetUpdate';
import { widgetAccessFor } from '../../../../server/widgets/widgetDevices';
import { ApiException } from '../../errors';
import { wearErrorResponse } from '../errorResponse';

const bodySchema = z.object({
  firecallId: z
    .string()
    .min(1)
    .refine((id) => !id.includes('/') && id !== '.' && id !== '..'),
});

/** Current state of the breathing apparatus teams, asked for on the watch (docs/wear-os.md). */
export async function POST(req: NextRequest) {
  try {
    const user = await userRequired(req);
    const body = bodySchema.safeParse(await req.json().catch(() => undefined));
    if (!body.success) return NextResponse.json({ error: 'invalid request' }, { status: 400 });
    const { firecallId } = body.data;
    // Reading is enough: a guest without write access sees the teams as well.
    const firecall = await verifyUserAuthorizedForFirecall(user, firecallId);
    if (firecall.deleted) throw new ApiException('firecall not found', { status: 404 });
    const { canWrite } = await widgetAccessFor(user.uid, { id: firecallId, group: firecall.group });
    const buildState = await loadAtemschutzWidgetState(firecallId, firecall);
    // The phone stores the text as it is, like the payload of a push.
    return NextResponse.json({ message: JSON.stringify(buildState(canWrite)) });
  } catch (err) {
    return wearErrorResponse(err);
  }
}
