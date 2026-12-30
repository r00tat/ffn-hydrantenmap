'use client';

import { useCallback, useMemo } from 'react';
import {
  canTransition,
  handoverPatch,
  newTruppKey,
  nextBereitstellung,
  truppBasis,
  truppDetailsPatch,
  withTruppName,
  type AtemschutzTrupp,
  type TruppInput,
  type TruppPatch,
} from '../../common/atemschutz';
import { sortVehiclesOwnFirst } from '../../common/vehicleGroups';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useOwnFleet from '../../hooks/useOwnFleet';
import useVehicles from '../../hooks/useVehicles';
import {
  addTrupp,
  deleteTrupp,
  updateTrupp,
  type AtemschutzActor,
} from './atemschutzStore';
import { planWarningOrQueue } from './ueberwachungWarnungQueue';
import useTruppTagebuch from './useTruppTagebuch';

/**
 * The staging area's view of the teams: writes and suggestions of `TruppsTab`.
 * Shared by the page and the widget of the firecall dashboard.
 *
 * @param trupps All rows of the firecall (`trupps.protokoll`).
 */
export default function useStagingTeamActions(
  firecallId: string,
  trupps: AtemschutzTrupp[],
) {
  const { uid } = useFirebaseLogin();
  const userId = uid ?? '';
  const fleet = useOwnFleet();
  const { vehicles, tacticalUnits } = useVehicles();
  const schreibeTagebuch = useTruppTagebuch();

  /**
   * Wohin ein Trupp entsendet wird: an ein Fahrzeug oder an eine taktische
   * Einheit des Einsatzes.
   *
   * Bewusst **keine Personen**. Ein Trupp wird einer Einheit unterstellt, nicht
   * einem Menschen — wer die Einheit gerade führt, steht an der Einheit und
   * kann wechseln, während der Trupp draußen ist. Ein Personenname im
   * Protokoll wäre dann falsch, ohne dass es jemandem auffällt.
   */
  const entsendetAnVorschlaege = useMemo(() => {
    const namen: string[] = [];
    const gesehen = new Set<string>();
    const add = (value?: string) => {
      const v = value?.trim();
      if (!v || gesehen.has(v.toLowerCase())) return;
      gesehen.add(v.toLowerCase());
      namen.push(v);
    };
    // Die eigenen Fahrzeuge zuerst, die fremden nach Feuerwehr.
    for (const fzg of sortVehiclesOwnFirst(vehicles, fleet)) add(fzg.name);
    for (const einheit of tacticalUnits) add(einheit.name);
    return namen;
  }, [vehicles, tacticalUnits, fleet]);

  const handleSaveTrupp = useCallback(
    async (input: TruppInput, trupp?: AtemschutzTrupp) => {
      const now = new Date().toISOString();
      const stamp: AtemschutzActor = { userId: userId, now };
      if (trupp?.id) {
        await updateTrupp(firecallId, trupp.id, truppDetailsPatch(trupp, input), stamp);
        return;
      }
      await addTrupp(
        firecallId,
        {
          ...truppBasis(withTruppName(input, trupps)),
          truppKey: newTruppKey(),
          laufendeNummer: 1,
          status: 'bereit',
          bereitSeit: now,
        },
        stamp,
      );
    },
    [userId, firecallId, trupps],
  );

  const handlePatchTrupp = useCallback(
    async (trupp: AtemschutzTrupp, patch: TruppPatch) => {
      // Die Schranke hier und nicht nur in der Oberfläche: Zwei Leute am
      // Sammelplatz sehen dieselbe Karte, und wer sie eine Sekunde später
      // drückt, arbeitet auf einem überholten Zustand.
      if (!trupp.id || !canTransition(trupp.status, patch.status)) return;
      // Vor dem Schreiben gemerkt: Danach steht am Objekt der neue Zustand.
      const warImEinsatz = trupp.status === 'imEinsatz';
      await updateTrupp(firecallId, trupp.id, patch, {
        userId: userId,
        now: new Date().toISOString(),
      });
      // Die Rückkehr **aus dem Einsatz** ist ein Einsatzereignis, egal wo sie
      // erfasst wird. Die Rückkehr eines nur zugeteilten Trupps ist keines: Er
      // war nie unter Atemschutz.
      if (warImEinsatz && patch.status === 'zurueck') {
        await schreibeTagebuch({ ...trupp, ...patch }, 'rueckkehr');
      }
      // Auch ein am Sammelplatz zugeteilter Trupp braucht die Terminplanung —
      // sie stellt fest, dass für ihn (noch) nichts fällig ist. Nicht
      // abgewartet: Eine Server Action hängt offline, der Dialog soll es nicht.
      // Offline reiht `planWarningOrQueue` die Planung zum Nachholen ein.
      void planWarningOrQueue(firecallId, trupp.id).catch((err) => {
        console.warn('Terminplanung der Atemschutzwarnung fehlgeschlagen', err);
      });
    },
    [userId, firecallId, schreibeTagebuch],
  );

  /** The team never went in: it is available at the staging area again. */
  const handleHandover = useCallback(
    async (trupp: AtemschutzTrupp) => {
      const now = new Date().toISOString();
      const patch = handoverPatch(trupp, now);
      if (!trupp.id || !patch) return;
      await updateTrupp(firecallId, trupp.id, patch, { userId: userId, now });
      void planWarningOrQueue(firecallId, trupp.id).catch((err) => {
        console.warn('Terminplanung der Atemschutzwarnung fehlgeschlagen', err);
      });
    },
    [userId, firecallId],
  );

  const handleWiederBereit = useCallback(
    async (trupp: AtemschutzTrupp) => {
      const now = new Date().toISOString();
      // Eine *neue* Zeile: Die alte bleibt als Nachweis unverändert stehen.
      await addTrupp(firecallId, nextBereitstellung(trupp, now), {
        userId: userId,
        now,
      });
    },
    [userId, firecallId],
  );

  const handleDeleteTrupp = useCallback(
    (id: string) => deleteTrupp(firecallId, id),
    [firecallId],
  );

  return {
    entsendetAnVorschlaege,
    onSave: handleSaveTrupp,
    onPatch: handlePatchTrupp,
    onHandover: handleHandover,
    onWiederBereit: handleWiederBereit,
    onDelete: handleDeleteTrupp,
  };
}
