import 'server-only';
import { ATEMSCHUTZ_TRUPP_COLLECTION_ID, type AtemschutzTrupp } from '../../common/atemschutz';
import { buildAtemschutzWidgetState, type AtemschutzWidgetState } from '../../common/atemschutzWidget';
import { FIRECALL_COLLECTION_ID, type Firecall } from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';
import { sendWidgetUpdate } from './sendWidgetUpdate';
import { devicesFor } from './widgetDevices';

/** The current state of the teams, for a user with or without write access. */
export async function loadAtemschutzWidgetState(
  firecallId: string,
  firecall: Pick<Firecall, 'name'>,
): Promise<(canWrite: boolean) => AtemschutzWidgetState> {
  const snap = await firestore
    .collection(FIRECALL_COLLECTION_ID)
    .doc(firecallId)
    .collection(ATEMSCHUTZ_TRUPP_COLLECTION_ID)
    .get();
  const trupps = snap.docs.map((d) => ({ ...(d.data() as AtemschutzTrupp), id: d.id }));
  const jetzt = new Date();
  return (canWrite) =>
    buildAtemschutzWidgetState({
      firecallId,
      firecallName: firecall.name ?? '',
      trupps,
      canWrite,
      jetzt,
    });
}

/**
 * Neuer Stand für die Atemschutz-Widgets eines Einsatzes (docs/startbildschirm.md).
 *
 * Ohne Gerätesatz-Vorgabe aus dem Flaschenbestand — wie die Warnungen des
 * Servers (`sendUeberwachungWarnungen`) und wie `AtemschutzWidgetSync` in der
 * offenen App, damit beide Wege dieselben Zeiten liefern.
 *
 * Zuerst wird nachgesehen, ob überhaupt ein Gerät das Widget für diesen Einsatz
 * hat: Aufgerufen wird nach jeder Trupp-Änderung, und ohne Widget sollen Einsatz
 * und Trupps nicht gelesen werden. `sendWidgetUpdate` liest die Geräte dann
 * zwar noch einmal, das ist aber nur bei liegendem Widget der Fall.
 *
 * Wirft nie: Die auslösende Aktion (Planung der Warnung, Lauf des Zeitplans)
 * darf am Widget nicht scheitern.
 */
export async function sendAtemschutzWidgetUpdate(firecallId: string): Promise<void> {
  try {
    const devices = await devicesFor(firecallId, 'atemschutz');
    if (devices.length === 0) return;
    const fcSnap = await firestore.collection(FIRECALL_COLLECTION_ID).doc(firecallId).get();
    if (!fcSnap.exists) return;
    const buildState = await loadAtemschutzWidgetState(firecallId, fcSnap.data() as Firecall);
    await sendWidgetUpdate(firecallId, 'atemschutz', buildState);
  } catch (err) {
    console.warn(`Atemschutz-Widget-Versand für ${firecallId} fehlgeschlagen`, err);
  }
}
