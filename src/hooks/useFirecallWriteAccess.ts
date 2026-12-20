'use client';

import { useContext } from 'react';
import { guestCanWrite, isFirecallGuest } from '../common/firecallGuest';
import useFirebaseLogin from './useFirebaseLogin';
import { FirecallContext } from './useFirecall';

/**
 * Darf der angemeldete Benutzer den Einsatz bearbeiten?
 *
 * Nein bei einem Einsatz auf „nur lesen" (docs/einsatz-archiv.md) — für
 * jeden, auch den Admin. Sonst sind nur Einsatz-Gäste (Zugang über einen
 * Share-Link) eingeschränkt — alle anderen Benutzer beziehen ihr Schreibrecht
 * über die Gruppen­mitgliedschaft. Die Durchsetzung liegt bei den
 * Firestore-Rules und den Server Actions; dieser Hook dient dazu,
 * Bedienelemente auszublenden, die ohnehin scheitern würden.
 */
export default function useFirecallWriteAccess(): boolean {
  const { firecall, firecallWrite } = useFirebaseLogin();
  const readOnly = useIsFirecallReadOnly();
  return !readOnly && guestCanWrite({ firecall, firecallWrite });
}

/** Der aktuelle Einsatz steht auf „nur lesen". */
export function useIsFirecallReadOnly(): boolean {
  const { firecall } = useContext(FirecallContext);
  return firecall?.readOnly === true;
}

/**
 * Gegenstück zu `useFirecallWriteAccess` für Hinweise an den Benutzer: `true`
 * nur für Einsatz-Gäste mit ausschließlichem Lesezugriff.
 */
export function useIsReadOnlyFirecallGuest(): boolean {
  const { firecall, firecallWrite } = useFirebaseLogin();
  const guest = { firecall, firecallWrite };
  return isFirecallGuest(guest) && !guestCanWrite(guest);
}
