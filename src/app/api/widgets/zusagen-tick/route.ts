import { NextResponse, type NextRequest } from 'next/server';
import cronRequired from '../../../../server/auth/cronRequired';
import { runZusagenTick } from '../../../../server/widgets/zusagenTicks';
import { ApiException } from '../../errors';

/**
 * Ein Tick der Kette des Zusagen-Widgets (docs/startbildschirm.md,
 * „Zusagen-Widget"). Aufrufer ist eine Cloud-Tasks-Aufgabe mit dem OIDC-Token
 * des Invokers, daher ein Route Handler hinter `cronRequired` und keine
 * Server Action — dieselbe Bauweise wie die Fristenprüfung der
 * Atemschutzüberwachung.
 *
 * Antwortet auch bei Fehlern im Versand mit 200: Eine Wiederholung durch
 * Cloud Tasks brächte nur einen zweiten Tick in dieselbe Kette.
 */

interface TickBody {
  firecallId?: unknown;
  alarmAt?: unknown;
}

async function readBody(req: NextRequest): Promise<TickBody> {
  try {
    return ((await req.json()) as TickBody | null) ?? {};
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  try {
    await cronRequired(req);
  } catch (err) {
    const status = err instanceof ApiException ? err.status : 403;
    return NextResponse.json({ error: (err as Error).message }, { status });
  }

  const body = await readBody(req);
  const { firecallId, alarmAt } = body;
  if (
    typeof firecallId !== 'string' ||
    !firecallId ||
    firecallId.includes('/') ||
    typeof alarmAt !== 'number' ||
    !Number.isFinite(alarmAt)
  ) {
    return NextResponse.json({ error: 'invalidBody' }, { status: 400 });
  }

  try {
    const result = await runZusagenTick({ firecallId, alarmAt });
    return NextResponse.json(result);
  } catch (err) {
    console.warn(`zusagen-tick für ${firecallId} fehlgeschlagen`, err);
    return NextResponse.json({ error: (err as Error).message }, { status: 200 });
  }
}
