import type { FirecallLocation, LocationStatus } from '../firebase/firestore';

/** A new status and the time that goes with it, unless one is recorded already. */
export function locationStatusPatch(
  location: Partial<FirecallLocation>,
  status: LocationStatus,
  now = new Date(),
): Partial<FirecallLocation> {
  const time = `${now.getHours().toString().padStart(2, '0')}:${now
    .getMinutes()
    .toString()
    .padStart(2, '0')}`;
  if (status === 'in arbeit' && !location.startTime) return { status, startTime: time };
  if ((status === 'erledigt' || status === 'kein einsatz') && !location.doneTime) {
    return { status, doneTime: time };
  }
  return { status };
}
