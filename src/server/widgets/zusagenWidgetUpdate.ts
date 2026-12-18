import 'server-only';
import { CREW_FUNKTIONEN_DOC_ID, resolveCrewFunktionen } from '../../common/crewFunktionen';
import {
  EINTEILUNG_DOC_ID,
  sanitizeEinteilungRules,
} from '../../common/crewProposal/einteilungRules';
import { GROUP_CONFIG_COLLECTION_ID } from '../../common/groupStammdaten';
import { parseTimestamp } from '../../common/time-format';
import { buildZusagenWidgetState } from '../../common/zusagenWidget';
import {
  FIRECALL_COLLECTION_ID,
  FIRECALL_CREW_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
  GROUP_COLLECTION_ID,
  type CrewAssignment,
  type Firecall,
  type Fzg,
} from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';
import { sendWidgetUpdate } from './sendWidgetUpdate';
import { devicesForGroup } from './widgetDevices';

/** Alarmzeit des Einsatzes in ms (`date`, auch in der alten deutschen Schreibweise). */
export function firecallAlarmAt(firecall: Pick<Firecall, 'date'>): number | undefined {
  return parseTimestamp(firecall.date)?.valueOf();
}

/**
 * Neuer Stand für die Zusagen-Widgets der Gruppe eines Einsatzes
 * (docs/startbildschirm.md, „Zusagen-Widget").
 *
 * Empfänger sind alle Geräte, die das Zusagen-Widget für die Gruppe des
 * Einsatzes angemeldet haben (`devicesForGroup`); ohne solche Geräte wird
 * nichts weiter gelesen. Der Rang der Personen aus dem Personalstand fehlt
 * bewusst: Er ändert nur die Wahl, kaum je den Modus, und die Personalliste
 * je Tick zu lesen wäre teuer. Die Beschriftung „Vorschlag"/„auffüllen" kann
 * daher bei Reservisten ohne Fahrzeug abweichen — die Ausführung in der App
 * rechnet mit dem Personalstand.
 *
 * Gelöschte Einsätze werden nicht verschickt: Das ist kein Entzug des
 * Zugriffs, und die Gruppe des Geräts bleibt angemeldet.
 *
 * Wirft nie: Auslöser sind Alarm, Kette und Aufträge aus dem Widget.
 */
export async function sendZusagenWidgetUpdate(
  firecallId: string,
  now: number = Date.now(),
): Promise<void> {
  try {
    const ref = firestore.collection(FIRECALL_COLLECTION_ID).doc(firecallId);
    const fcSnap = await ref.get();
    const firecall = fcSnap.data() as Firecall | undefined;
    if (!fcSnap.exists || !firecall || firecall.deleted === true || !firecall.group) return;
    const groupId = firecall.group;
    const devices = await devicesForGroup(groupId, 'zusagen');
    if (devices.length === 0) return;

    const groupConfig = firestore
      .collection(GROUP_COLLECTION_ID)
      .doc(groupId)
      .collection(GROUP_CONFIG_COLLECTION_ID);
    const [crewSnap, vehicleSnap, rulesSnap, funktionenSnap] = await Promise.all([
      ref.collection(FIRECALL_CREW_COLLECTION_ID).get(),
      ref.collection(FIRECALL_ITEMS_COLLECTION_ID).where('type', '==', 'vehicle').get(),
      groupConfig.doc(EINTEILUNG_DOC_ID).get(),
      groupConfig.doc(CREW_FUNKTIONEN_DOC_ID).get(),
    ]);
    const crew = crewSnap.docs.map((d) => ({ ...(d.data() as CrewAssignment), id: d.id }));
    const vehicles = vehicleSnap.docs.map((d) => ({ ...(d.data() as Fzg), id: d.id }));
    const rules = sanitizeEinteilungRules(rulesSnap.data());
    const funktionen = resolveCrewFunktionen(funktionenSnap.data());

    await sendWidgetUpdate(
      firecallId,
      'zusagen',
      (canWrite) =>
        buildZusagenWidgetState({
          firecallId,
          firecallName: firecall.name ?? '',
          alarmAt: firecallAlarmAt(firecall) ?? 0,
          canWrite,
          crew,
          vehicles,
          funktionen,
          rules,
          dispatchOrder: firecall.dispatchOrder,
          now,
        }),
      { devices, firecall },
    );
  } catch (err) {
    console.warn(`Zusagen-Widget-Versand für ${firecallId} fehlgeschlagen`, err);
  }
}
