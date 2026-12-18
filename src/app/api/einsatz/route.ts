import { NextRequest, NextResponse } from 'next/server';
import { ApiException } from '../errors';
import { authorizeTokenForGroup } from '../../../server/auth/authorizeTokenForGroup';
import { fetchBlaulichtSmsAlarms } from '../../../server/blaulichtsms/fetchAlarms';
import { createFirecallFromAlarm } from '../../../server/blaulichtsms/createFirecallFromAlarm';
import type { BlaulichtSmsAlarm } from '../../../common/blaulichtsms';
import { requestOrigin } from '../../../server/auth/baseUrl';
import { startZusagenChain } from '../../../server/widgets/zusagenTicks';

interface CreateEinsatzBody {
  group?: string;
  alarmId?: string;
  latest?: boolean;
}

export async function POST(req: NextRequest) {
  try {
    let body: CreateEinsatzBody;
    try {
      body = (await req.json()) as CreateEinsatzBody;
    } catch {
      throw new ApiException('invalid JSON body', { status: 400 });
    }

    const { group, alarmId, latest } = body;
    if (!group || typeof group !== 'string') {
      throw new ApiException('field "group" is required and must be a string', {
        status: 400,
      });
    }
    const hasAlarmId = typeof alarmId === 'string' && alarmId.length > 0;
    if (hasAlarmId && latest === true) {
      throw new ApiException(
        'provide only one of "alarmId" or "latest": true, not both',
        { status: 400 },
      );
    }
    if (!hasAlarmId && latest !== true) {
      throw new ApiException(
        'provide exactly one of "alarmId" (non-empty string) or "latest": true',
        { status: 400 },
      );
    }

    const auth = await authorizeTokenForGroup(req, group);

    // Die Liste wird einmal geladen: Sie liefert den auslösenden Alarm und die
    // zugehörigen Alarme desselben Einsatzes (siehe docs/blaulicht-sms.md).
    const alarms = await fetchBlaulichtSmsAlarms(group);

    let alarm: BlaulichtSmsAlarm | undefined;
    if (hasAlarmId) {
      alarm = alarms.find((a) => a.alarmId === alarmId);
      if (!alarm) {
        throw new ApiException(
          `alarm ${alarmId} not found for group ${group}`,
          { status: 404 },
        );
      }
    } else {
      if (alarms.length === 0) {
        throw new ApiException(`no alarms available for group ${group}`, {
          status: 404,
        });
      }
      // Don't trust the fetch order — pick the most recent alarm by date,
      // matching the defensive sorting used in the UI (EinsatzDialog, page.tsx).
      [alarm] = [...alarms].sort(
        (a, b) =>
          new Date(b.alarmDate).getTime() - new Date(a.alarmDate).getTime(),
      );
    }

    const result = await createFirecallFromAlarm(
      alarm,
      group,
      auth.owner,
      alarms,
    );

    // Zusagen-Widget: Kette der Ticks, nur wenn ein Widget der Gruppe
    // angemeldet ist (docs/startbildschirm.md). Hier nur eine Abfrage und ein
    // Cloud Task; Abgleich und Versand macht der erste Tick. Wirft nie.
    const linkedIds = result.blaulichtSmsAlarmIds ?? [alarm.alarmId];
    const linkedAlarms = alarms.filter((a) => linkedIds.includes(a.alarmId));
    const alarmTimes = linkedAlarms
      .map((a) => new Date(a.alarmDate).getTime())
      .filter((t) => Number.isFinite(t));
    const chain = {
      firecallId: result.id,
      groupId: group,
      alarmAt: alarmTimes.length ? Math.min(...alarmTimes) : Date.now(),
    };
    await startZusagenChain(chain);

    // Die öffentliche URL kommt aus den Forwarded-Headern des Requests —
    // Cloud Run kennt seine Custom Domain nicht als Umgebungsvariable, reicht
    // aber den Original-Host durch. `req.nextUrl.origin` darf dahinter nicht
    // verwendet werden: dort steht die interne Container-Adresse
    // (z.B. http://0.0.0.0:8080). NEXTAUTH_URL und die Request-Origin bleiben
    // als Fallback für die lokale Entwicklung.
    const baseUrl = (
      (await requestOrigin()) ??
      process.env.NEXTAUTH_URL ??
      req.nextUrl.origin
    ).replace(/\/+$/, '');

    return NextResponse.json({
      ...result,
      url: `${baseUrl}/einsatz/${result.id}`,
    });
  } catch (err: any) {
    console.error(`POST /api/einsatz failed: ${err}`);
    return NextResponse.json(
      { error: err.message },
      { status: err.status || 500 },
    );
  }
}
