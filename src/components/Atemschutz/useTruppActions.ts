'use client';

import { useCallback, useMemo } from 'react';
import {
  buildDruckabfrage,
  canTransition,
  endMonitoringPatch,
  entsendePatch,
  naechsteZuteilung,
  neuerUeberwachungsTrupp,
  quickTrupp,
  sammelplatzUebergabePatch,
  type AtemschutzTrupp,
  type DruckabfrageInput,
  type TruppInput,
  type TruppPatch,
  type TruppStatus,
} from '../../common/atemschutz';
import { sortierteAbfragen } from '../../common/atemschutzUeberwachung';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import {
  addDruckabfrage,
  addTrupp,
  updateTrupp,
  updateUeberwachung,
  type AtemschutzActor,
} from './atemschutzStore';
import type { EinsatzauftragEingabe } from './EinsatzauftragDialog';
import { planWarningOrQueue } from './ueberwachungWarnungQueue';
import useTruppTagebuch from './useTruppTagebuch';

/**
 * Die Aktion passt nicht zum Status des Trupps. `message` ist der Status, an
 * dem sie scheiterte — die Dialoge übergehen das still, der Handler der
 * Widget-Aufträge meldet es dem Popup.
 */
export class TransitionError extends Error {
  constructor(public readonly status: TruppStatus) {
    super(status);
    this.name = 'TransitionError';
  }
}

/** Für die Dialoge: ein überholter Zustand ist kein Fehler, alles andere schon. */
export function ignoreTransition(err: unknown): void {
  if (!(err instanceof TransitionError)) throw err;
}

/**
 * Die Statuswechsel und Meldungen eines Trupps in der Atemschutzüberwachung —
 * Patch bauen, lokal schreiben, Einsatztagebuch, Termin der Warnung.
 *
 * Ein Hook und keine reinen Funktionen, weil Tagebuch und Anmeldung an Hooks
 * hängen. Ihn nutzen die Dialoge von `UeberwachungPage` **und** der Handler der
 * Widget-Aufträge (`useAtemschutzWidgetAction`): Was am Startbildschirm erfasst
 * wird, geht denselben Weg wie ein Klick auf der Karte.
 *
 * Passt eine Aktion nicht zum Status (zwei Geräte sehen denselben Trupp, und
 * wer eine Sekunde später drückt, arbeitet auf einem überholten Zustand),
 * wirft sie `TransitionError`, ohne etwas zu schreiben.
 */
export default function useTruppActions(
  firecallId: string,
  options?: {
    /** Nach einem Einsatzauftrag — die Seite holt dann den Push-Token. */
    onEntsendet?: () => void;
  },
) {
  const { uid } = useFirebaseLogin();
  const schreibeTagebuch = useTruppTagebuch();
  const hatEinsatz = !!firecallId && firecallId !== 'unknown';
  const onEntsendet = options?.onEntsendet;

  const actorNow = useCallback(
    (): AtemschutzActor => ({
      userId: uid ?? '',
      now: new Date().toISOString(),
    }),
    [uid],
  );

  /**
   * Den Termin der nächsten Warnung neu planen (Cloud Tasks, serverseitig).
   *
   * Nach jedem Schreibvorgang, der die Fristen verschiebt — der Client schreibt
   * direkt in Firestore, der Server bekommt das sonst nicht mit. Fehler bleiben
   * im Log: Der Zeitplan ist das Netz darunter, und die Seite warnt selbst.
   * Dieselbe Server Action schickt auch den neuen Stand an die Widgets.
   *
   * Nicht abgewartet: Eine Server Action braucht den Server, und offline hinge
   * sonst jeder Dialog (Druckabfrage, Übernahme, Auftrag) an ihr, obwohl die
   * Daten längst lokal gespeichert sind.
   */
  const planeWarnung = useCallback(
    async (truppId?: string) => {
      if (!truppId || !hatEinsatz) return;
      void planWarningOrQueue(firecallId, truppId).catch((err) => {
        console.warn('Terminplanung der Atemschutzwarnung fehlgeschlagen', err);
      });
    },
    [firecallId, hatEinsatz],
  );

  const druckabfrage = useCallback(
    async (trupp: AtemschutzTrupp, input: DruckabfrageInput) => {
      if (!trupp.id) return;
      // Die Karte bietet die Abfrage nur im Einsatz an.
      if (trupp.status !== 'imEinsatz') throw new TransitionError(trupp.status);
      const stamp = actorNow();
      const abfrage = buildDruckabfrage(input, {
        uid: stamp.userId,
        jetzt: stamp.now,
      });
      // Vor dem Schreiben bestimmt: Danach steht die neue Meldung mit drin,
      // und „ist das die erste?" wäre nicht mehr zu beantworten.
      const bisher = sortierteAbfragen(trupp);
      const zielNeu = !!abfrage.amZiel && !bisher.some((a) => a.amZiel);
      const rueckzugNeu = !!abfrage.rueckzug && !bisher.some((a) => a.rueckzug);

      await addDruckabfrage(firecallId, trupp, abfrage, stamp);

      // Ankunft und Rückzug sind Einsatzereignisse und gehen immer hinein.
      if (zielNeu) await schreibeTagebuch(trupp, 'amZiel', abfrage);
      if (rueckzugNeu) await schreibeTagebuch(trupp, 'rueckzug', abfrage);
      // Die freie Meldung nur mit Haken — und nur, wenn sie nicht ohnehin
      // schon als Ankunft oder Rückzug im Tagebuch steht. Sonst stünden zwei
      // oder drei Zeilen über denselben Funkspruch.
      if (input.tagebuch && !zielNeu && !rueckzugNeu) {
        await schreibeTagebuch(trupp, 'meldung', abfrage);
      }

      // Der gemessene Verbrauch verschiebt den Rückzugszeitpunkt, und eine
      // Meldung erledigt die nächste Drittelmarke.
      await planeWarnung(trupp.id);
    },
    [actorNow, firecallId, planeWarnung, schreibeTagebuch],
  );

  const einsatzauftrag = useCallback(
    async (trupp: AtemschutzTrupp, eingabe: EinsatzauftragEingabe) => {
      if (!trupp.id) return;
      if (!canTransition(trupp.status, 'imEinsatz')) {
        throw new TransitionError(trupp.status);
      }
      const stamp = actorNow();
      const patch = entsendePatch({ ...eingabe, trupp, uid: stamp.userId });
      await updateTrupp(firecallId, trupp.id, patch, stamp);
      // Der Trupp **nach** dem Schreibvorgang: Das lokale Objekt kennt den
      // eben gegebenen Auftrag noch nicht.
      await schreibeTagebuch({ ...trupp, ...patch }, 'auftrag');
      onEntsendet?.();
      // Ab hier laufen die Fristen — vorher gab es keine.
      await planeWarnung(trupp.id);
    },
    [actorNow, firecallId, onEntsendet, planeWarnung, schreibeTagebuch],
  );

  const rueckkehr = useCallback(
    async (trupp: AtemschutzTrupp, patch: TruppPatch) => {
      if (!trupp.id) return;
      // Dieselbe Schranke wie am Sammelplatz: Zwei Geräte sehen dieselbe
      // Karte, und wer eine Sekunde später drückt, arbeitet auf einem
      // überholten Zustand.
      if (!canTransition(trupp.status, patch.status)) {
        throw new TransitionError(trupp.status);
      }
      const warImEinsatz = trupp.status === 'imEinsatz';
      await updateTrupp(firecallId, trupp.id, patch, actorNow());
      if (warImEinsatz && patch.status === 'zurueck') {
        await schreibeTagebuch({ ...trupp, ...patch }, 'rueckkehr');
      }
      // Bei der Rückkehr fällt der Termin weg; die Planung meldet das mit
      // `nothingDue`.
      await planeWarnung(trupp.id);
    },
    [actorNow, firecallId, planeWarnung, schreibeTagebuch],
  );

  const bereitZumAbmarsch = useCallback(
    async (trupp: AtemschutzTrupp) => {
      // Wie die Karte: nur ein zurückgekehrter Trupp, der noch nicht an den
      // Sammelplatz übergeben ist.
      if (trupp.status !== 'zurueck' || trupp.ueberwachungBis) {
        throw new TransitionError(trupp.status);
      }
      const stamp = actorNow();
      // Wie „erneut in den Einsatz", nur ohne Abmarsch: Der Trupp steht wieder
      // bereit, die Einheit behält ihn.
      const id = await addTrupp(
        firecallId,
        naechsteZuteilung({
          vorherige: trupp,
          jetzt: stamp.now,
          uid: stamp.userId,
        }),
        stamp,
      );
      // Ein Termin entsteht so nicht (`nothingDue`), aber dieselbe Server
      // Action schickt den neuen Stand an die Widgets der anderen Geräte.
      await planeWarnung(id);
    },
    [actorNow, firecallId, planeWarnung],
  );

  const anSammelplatz = useCallback(
    async (trupp: AtemschutzTrupp) => {
      if (!trupp.id) return;
      if (trupp.status !== 'zurueck') throw new TransitionError(trupp.status);
      const stamp = actorNow();
      // Kein Zustandswechsel: `zurueck` bleibt `zurueck`. Die neue
      // Bereitstellung entsteht am Sammelplatz über „wieder bereitstellen" —
      // dort wird regeneriert, und dort steht, wer das tut.
      await updateUeberwachung(
        firecallId,
        trupp.id,
        sammelplatzUebergabePatch({ jetzt: stamp.now }),
        stamp,
      );
    },
    [actorNow, firecallId],
  );

  /** Dismisses a team that is not deployed. */
  const dismiss = useCallback(
    async (trupp: AtemschutzTrupp) => {
      if (trupp.status === 'zurueck') return anSammelplatz(trupp);
      const patch = endMonitoringPatch(trupp, actorNow().now);
      if (!patch) throw new TransitionError(trupp.status);
      return rueckkehr(trupp, patch);
    },
    [actorNow, anSammelplatz, rueckkehr],
  );

  /**
   * Neuer Trupp der Überwachung (Widget-Popup „+"). `planeWarnung` schickt den
   * neuen Stand auch an die Widgets der anderen Geräte.
   */
  const anlegen = useCallback(
    async (input: TruppInput): Promise<string | undefined> => {
      if (!hatEinsatz) return undefined;
      const stamp = actorNow();
      const id = await addTrupp(firecallId, neuerUeberwachungsTrupp(input, stamp), stamp);
      await planeWarnung(id);
      return id;
    },
    [actorNow, firecallId, hatEinsatz, planeWarnung],
  );

  /** Team of the watch without names, see `quickTrupp`. */
  const createQuick = useCallback(
    async (id: string, existing: readonly AtemschutzTrupp[]): Promise<string> => {
      const stamp = actorNow();
      const data = quickTrupp(existing, stamp);
      await addTrupp(firecallId, data, stamp, id);
      await planeWarnung(id);
      return data.truppName ?? '';
    },
    [actorNow, firecallId, planeWarnung],
  );

  return useMemo(
    () => ({
      actorNow,
      planeWarnung,
      druckabfrage,
      einsatzauftrag,
      rueckkehr,
      bereitZumAbmarsch,
      anSammelplatz,
      dismiss,
      anlegen,
      createQuick,
    }),
    [actorNow, planeWarnung, druckabfrage, einsatzauftrag, rueckkehr, bereitZumAbmarsch, anSammelplatz, dismiss, anlegen, createQuick],
  );
}
