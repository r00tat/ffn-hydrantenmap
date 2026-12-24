import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { consumeLiveTokenQuota } from '../../../../server/ai/liveTokenQuota';
import { runWearAssistant } from '../../../../server/ai/wearAssistant';
import userRequired from '../../../../server/auth/userRequired';
import { verifyUserAuthorizedForFirecall } from '../../../../server/auth/verifyUserAuthorizedForFirecall';
import { assertGroupFeature } from '../../../../server/groups/featureCheck';
import { ApiException } from '../../errors';
import { wearErrorResponse } from '../errorResponse';

const text = z.string().trim().min(1).max(2000);
const bodySchema = z.object({
  firecallId: z
    .string()
    .min(1)
    .refine((id) => !id.includes('/') && id !== '.' && id !== '..'),
  text,
  position: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .optional(),
  history: z.array(z.object({ user: text, answer: text })).max(10).default([]),
});

/** One spoken sentence of the watch for the assistant (docs/wear-os.md). */
export async function POST(req: NextRequest) {
  try {
    const user = await userRequired(req);
    const body = bodySchema.safeParse(await req.json().catch(() => undefined));
    if (!body.success) return NextResponse.json({ error: 'invalid request' }, { status: 400 });
    const { firecallId, ...input } = body.data;
    const firecall = await verifyUserAuthorizedForFirecall(user, firecallId, {
      requireWrite: true,
    });
    await assertGroupFeature(firecall.group, 'ki');
    if (!(await consumeLiveTokenQuota(user.uid))) {
      throw new ApiException('Das Tageskontingent des Assistenten ist aufgebraucht.', {
        status: 409,
      });
    }
    const answer = await runWearAssistant({
      firecall: { ...firecall, id: firecallId },
      user: { uid: user.uid, email: user.email },
      ...input,
    });
    return NextResponse.json({ message: answer });
  } catch (err) {
    return wearErrorResponse(err);
  }
}
