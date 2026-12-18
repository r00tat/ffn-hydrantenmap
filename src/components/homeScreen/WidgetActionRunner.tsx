'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import {
  parseWidgetActionRequest,
  type WidgetActionRequest,
} from '../../common/widgetAction';
import type { WidgetType } from '../../common/widgetPush';
import {
  completeWidgetAction,
  onWidgetAction,
  takePendingWidgetAction,
} from '../../lib/nativeHomeScreen';

/**
 * Was ein Handler zurückgibt: `label` für die Standardmeldung („… gespeichert"),
 * `message` ersetzt sie — etwa das Ergebnis des Vorschlags oder den Hinweis,
 * dass offline gespeichert wurde.
 */
export interface WidgetActionOutcome {
  label: string;
  message?: string;
}

export type WidgetActionHandler = (request: WidgetActionRequest) => Promise<WidgetActionOutcome>;

type Handlers = Partial<Record<WidgetType, WidgetActionHandler>>;

interface Outcome {
  ok: boolean;
  message: string;
}

/**
 * Aufträge, deren Handler gerade läuft — modulweit, damit auch eine zweite
 * Instanz des Runners dieselbe Ausführung abwartet statt sie zu wiederholen.
 */
const inFlight = new Map<string, Promise<Outcome>>();

const DONE_KEY = 'widgetActionsDone';
const DONE_LIMIT = 50;

function readDone(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(DONE_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

function markDone(id: string) {
  const done = [...readDone().filter((x) => x !== id), id].slice(-DONE_LIMIT);
  try {
    sessionStorage.setItem(DONE_KEY, JSON.stringify(done));
  } catch {
    // ohne sessionStorage nur innerhalb dieses Renders geschützt
  }
}

/**
 * Führt Aufträge der Widget-Popups aus (docs/startbildschirm.md, „Aufträge vom
 * Widget"). Die Logik gehört dem Handler des Widget-Typs; hier stehen nur
 * Prüfung, Schutz gegen doppeltes Ausführen und die Antwort an das Popup.
 */
export default function WidgetActionRunner({
  handlers,
  onMessage,
}: {
  /** Handler je Widget-Typ; eingehängt über `WidgetActionHost`. */
  handlers?: Handlers;
  /** Snackbar für Aufträge, die über den Rückfall (App geöffnet) ankamen. */
  onMessage?: (text: string) => void;
}) {
  const t = useTranslations('widgetAction');
  const handlersRef = useRef<Handlers>(handlers ?? {});
  const tRef = useRef(t);
  const onMessageRef = useRef(onMessage);

  useEffect(() => {
    handlersRef.current = handlers ?? {};
    tRef.current = t;
    onMessageRef.current = onMessage;
  });

  useEffect(() => {
    const execute = async (request: WidgetActionRequest): Promise<Outcome> => {
      const handler = handlersRef.current[request.type];
      try {
        if (!handler) throw new Error(request.type);
        const { label, message } = await handler(request);
        markDone(request.id);
        return { ok: true, message: message ?? tRef.current('saved', { label }) };
      } catch (err) {
        return {
          ok: false,
          message: tRef.current('failed', { message: (err as Error).message }),
        };
      }
    };

    const run = async (raw: unknown, fromStart: boolean) => {
      const id =
        raw && typeof raw === 'object' ? (raw as { id?: unknown }).id : undefined;
      const request = parseWidgetActionRequest(raw);
      if (!request) {
        if (typeof id === 'string') {
          await completeWidgetAction({ id, ok: false, message: tRef.current('invalid') });
        }
        return;
      }
      if (readDone().includes(request.id)) {
        await completeWidgetAction({ id: request.id, ok: true });
        return;
      }
      // Läuft derselbe Auftrag noch (Rückfall nach 4 s, während der Handler
      // arbeitet), wartet die zweite Zustellung auf das Ergebnis der ersten.
      let pending = inFlight.get(request.id);
      if (!pending) {
        pending = execute(request).finally(() => inFlight.delete(request.id));
        inFlight.set(request.id, pending);
      }
      const outcome = await pending;
      await completeWidgetAction({ id: request.id, ...outcome });
      if (fromStart) onMessageRef.current?.(outcome.message);
    };
    void takePendingWidgetAction().then((raw) => raw && run(raw, true));
    // `fromStart` setzt der native Teil, wenn der Rückfall die schon laufende
    // App erreicht (MainActivity.onNewIntent → notifyPendingStartAction).
    return onWidgetAction(
      (raw) =>
        void run(
          raw,
          !!raw && typeof raw === 'object' && (raw as { fromStart?: unknown }).fromStart === true,
        ),
    );
  }, []);

  return null;
}
