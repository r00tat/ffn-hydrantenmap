'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFirecallId } from '../../hooks/useFirecall';
import { onReconnect } from '../../lib/connectivity';
import {
  getWidgetRegistration,
  onWidgetRegistrationChanged,
  type WidgetRegistration,
} from '../../lib/nativeHomeScreen';
import { registerWidgetDevice, type WidgetDeviceRegistration } from './widgetDeviceActions';

/**
 * Meldet dieses Gerät für die Widget-Nachrichten an (docs/startbildschirm.md).
 * Nur in der App mit Plugin. Das Atemschutz-Widget hängt am in der App
 * gewählten Einsatz, das Zusagen-Widget an den Gruppen (setzt der Server).
 * Ohne gewählten Einsatz wird deshalb nur das Zusagen-Widget angemeldet.
 * Ohne Widgets auf dem Startbildschirm meldet es ab — dafür braucht es keinen
 * gewählten Einsatz. Scheitert der Aufruf, folgt ein neuer Versuch beim Reconnect.
 */
export default function WidgetDeviceSync() {
  const firecallId = useFirecallId();
  const [registration, setRegistration] = useState<WidgetRegistration>();
  const [reconnects, setReconnects] = useState(0);
  const lastSent = useRef('');

  const load = useCallback(() => {
    void getWidgetRegistration().then(setRegistration);
  }, []);

  useEffect(() => {
    load();
    return onWidgetRegistrationChanged(load);
  }, [load]);

  useEffect(() => onReconnect(() => setReconnects((n) => n + 1)), []);

  useEffect(() => {
    if (!registration?.installationId) return;
    let payload: WidgetDeviceRegistration;
    const hasFirecall = !!firecallId && firecallId !== 'unknown';
    const withFirecall = registration.widgets.includes('atemschutz');
    if (registration.widgets.length === 0) {
      payload = { ...registration, firecallId: '', widgets: [] };
    } else if (!registration.token) {
      return;
    } else if (withFirecall && hasFirecall) {
      payload = { ...registration, firecallId };
    } else if (registration.widgets.includes('zusagen')) {
      // Ohne Atemschutz-Widget oder ohne gewählten Einsatz: nur die Widgets,
      // die keinen Einsatz brauchen.
      payload = {
        ...registration,
        firecallId: '',
        widgets: registration.widgets.filter((w) => w !== 'atemschutz'),
      };
    } else {
      return;
    }
    const key = JSON.stringify(payload);
    if (key === lastSent.current) return;
    lastSent.current = key;
    registerWidgetDevice(payload).catch((error: unknown) => {
      // Beim nächsten Reconnect (oder geänderten Daten) erneut versuchen.
      lastSent.current = '';
      console.warn('Widget-Registrierung fehlgeschlagen', error);
    });
  }, [firecallId, registration, reconnects]);

  return null;
}
