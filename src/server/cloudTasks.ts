import 'server-only';

import { GoogleAuth } from 'google-auth-library';
import { getBaseUrl } from './auth/baseUrl';

/**
 * Eine Cloud-Tasks-Aufgabe auf der Queue der App anlegen — gemeinsam genutzt
 * von den Terminen der Atemschutzüberwachung (`ueberwachungTasks.ts`) und der
 * Kette des Zusagen-Widgets (`zusagenTicks.ts`).
 *
 * Beide liegen auf derselben Queue (`ATEMSCHUTZ_TASKS_QUEUE`) und rufen mit
 * dem OIDC-Token desselben Invokers (`ATEMSCHUTZ_TASKS_INVOKER`) einen
 * Endpoint hinter `cronRequired` auf. Der Aufgabenname ist die
 * Dublettensperre: Eine zweite Aufgabe mit gleichem Namen lehnt Cloud Tasks
 * mit 409 (`ALREADY_EXISTS`) ab, das ist hier `duplicate` und kein Fehler.
 */

const TASKS_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';

export type EnqueueStatus =
  | 'planned'
  /** Dieselbe Aufgabe gab es schon — der Regelfall bei wiederholten Aufrufen. */
  | 'duplicate'
  /** Keine Queue konfiguriert — lokal der Normalfall. */
  | 'notConfigured'
  | 'failed';

export interface EnqueueResult {
  status: EnqueueStatus;
  error?: string;
}

export interface CloudTasksConfig {
  /** `projects/<p>/locations/<l>/queues/<q>` */
  queue: string;
  /** Der Service Account, mit dessen OIDC-Token die Aufgabe aufruft. */
  invoker: string;
}

/**
 * Ohne Konfiguration wird nicht geplant, und das ist kein Fehler: In der
 * Entwicklung gibt es keine Queue.
 */
export function cloudTasksConfig(): CloudTasksConfig | undefined {
  const queue = process.env.ATEMSCHUTZ_TASKS_QUEUE?.trim();
  const invoker = process.env.ATEMSCHUTZ_TASKS_INVOKER?.trim();
  if (!queue || !invoker) return undefined;
  return { queue, invoker };
}

let auth: GoogleAuth | undefined;
function getAuth(): GoogleAuth {
  // Erst beim ersten Aufruf erzeugt — dieselbe Rücksicht wie in
  // `actions/maps/routes.ts`: Vitest hebt die `vi.mock`-Factory über die
  // Deklarationen des Testmoduls.
  if (!auth) auth = new GoogleAuth({ scopes: [TASKS_SCOPE] });
  return auth;
}

/** Cloud Tasks erlaubt im Namen nur Buchstaben, Ziffern, Bindestrich und Unterstrich. */
export function taskNamePart(value: string, maxLength = 80): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, maxLength);
}

export interface EnqueueArgs {
  /** Name der Aufgabe (nur `[A-Za-z0-9_-]`), zugleich die Dublettensperre. */
  taskId: string;
  /** Zeitpunkt (ISO), zu dem die Aufgabe anläuft. */
  scheduleTime: string;
  /** Pfad des aufgerufenen Endpoints, etwa `/api/widgets/zusagen-tick`. */
  path: string;
  /** JSON-Rumpf des Aufrufs. */
  body: unknown;
  /** Vorsilbe der Log-Zeilen bei Fehlern. */
  logLabel: string;
}

/**
 * Legt die Aufgabe an. Wirft nicht: Fehler stehen im Ergebnis und im Log —
 * der Aufrufer plant eine Verbesserung, keinen Pflichtschritt.
 */
export async function enqueueCloudTask({
  taskId,
  scheduleTime,
  path,
  body,
  logLabel,
}: EnqueueArgs): Promise<EnqueueResult> {
  const config = cloudTasksConfig();
  if (!config) return { status: 'notConfigured' };
  try {
    const baseUrl = await getBaseUrl();
    const token = await getAuth().getAccessToken();
    const response = await fetch(`https://cloudtasks.googleapis.com/v2/${config.queue}/tasks`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        task: {
          name: `${config.queue}/tasks/${taskId}`,
          scheduleTime,
          httpRequest: {
            url: `${baseUrl}${path}`,
            httpMethod: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: Buffer.from(JSON.stringify(body)).toString('base64'),
            oidcToken: {
              serviceAccountEmail: config.invoker,
              // Dieselbe Audience, die `cronRequired` erwartet — ohne Angabe
              // gilt dort `getBaseUrl()`.
              audience: baseUrl,
            },
          },
        },
      }),
    });
    if (response.status === 409) {
      // Dieselbe Aufgabe steht schon in der Queue (`ALREADY_EXISTS`).
      return { status: 'duplicate' };
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.error(`${logLabel} fehlgeschlagen (${response.status})`, text.slice(0, 500));
      return { status: 'failed', error: `HTTP ${response.status}` };
    }
    return { status: 'planned' };
  } catch (err) {
    console.error(`${logLabel} fehlgeschlagen`, err);
    return { status: 'failed', error: (err as Error).message };
  }
}
