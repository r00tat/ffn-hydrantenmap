'use client';

import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ATEMSCHUTZ_TRUPP_COLLECTION_ID,
  editDruckabfrage,
  nextTruppName,
  ownFeuerwehr,
  sanitizeTruppGeraete,
  truppLabel,
  uebernahmePatch,
  withTruppName,
  type AtemschutzTrupp,
  type Druckabfrage,
  type DruckabfrageInput,
  type TruppEvent,
  type TruppEventInput,
  type TruppGeraet,
  type TruppInput,
} from '../../common/atemschutz';
import {
  berechneStand,
  sortierteAbfragen,
  vorgabeGeraetesatz,
} from '../../common/atemschutzUeberwachung';
import { dedupePersonNames } from '../../common/personNameMatch';
import { sortVehiclesOwnFirst } from '../../common/vehicleGroups';
import useAtemschutzGeraete, {
  useAtemschutzSearchGroupIds,
} from '../../hooks/useAtemschutzGeraete';
import useAtemschutzPersonSuggestions from '../../hooks/useAtemschutzPersonSuggestions';
import useFirebaseLogin from '../../hooks/useFirebaseLogin';
import useFirecall from '../../hooks/useFirecall';
import useGroupFeuerwehrName from '../../hooks/useGroupFeuerwehrName';
import useOwnFleet from '../../hooks/useOwnFleet';
import usePendingDocIds from '../../hooks/usePendingDocIds';
import useRegisterMessaging from '../../hooks/useRegisterMessaging';
import useVehicles from '../../hooks/useVehicles';
import ConfirmDialog from '../dialogs/ConfirmDialog';
import { FIRECALL_COLLECTION_ID } from '../firebase/firestore';
import DruckabfrageDialog, { type DruckabfrageEreignis } from './DruckabfrageDialog';
import EinsatzauftragDialog from './EinsatzauftragDialog';
import TruppDialog from './TruppDialog';
import TruppEventDialog from './TruppEventDialog';
import TruppGeraeteDialog from './TruppGeraeteDialog';
import TruppZeitDialog from './TruppZeitDialog';
import type { UeberwachungCardProps } from './UeberwachungCard';
import UeberwachungDialog, {
  type UeberwachungEingabe,
} from './UeberwachungDialog';
import {
  deleteDruckabfrage,
  replaceDruckabfrage,
  updateTruppEvent,
  updateUeberwachung,
} from './atemschutzStore';
import { einheitOptionen } from './einheiten';
import useTruppActions, { ignoreTransition } from './useTruppActions';

const NO_GROUPS: string[] = [];

/** The part of the card props that acts on the team. */
export type TruppCardHandlers = Omit<
  UeberwachungCardProps,
  'trupp' | 'jetzt' | 'vorgabe' | 'canWrite' | 'istAktuell'
>;

/** The dialogs around a team, one at a time. */
export type TruppDialogState =
  | { art: 'trupp' }
  | { art: 'ueberwachung'; trupp: AtemschutzTrupp }
  | { art: 'druckabfrage'; trupp: AtemschutzTrupp; ereignis?: DruckabfrageEreignis }
  | { art: 'geraete'; trupp: AtemschutzTrupp }
  | {
      art: 'einsatzauftrag';
      trupp: AtemschutzTrupp;
      /** Opened right after creating the team. */
      justCreated?: boolean;
    }
  | { art: 'rueckkehr'; trupp: AtemschutzTrupp }
  | { art: 'dismiss'; trupp: AtemschutzTrupp }
  | { art: 'abfrageBearbeiten'; trupp: AtemschutzTrupp; abfrage: Druckabfrage }
  | { art: 'ereignisBearbeiten'; trupp: AtemschutzTrupp; event: TruppEvent };

export interface UseTruppDialogsArgs {
  firecallId: string;
  /** All rows of the firecall (`trupps.protokoll`). */
  trupps: AtemschutzTrupp[];
  /** The running clock, for the estimated pressure in the pressure check. */
  jetzt: Date;
  /** The own unit of this device (`leseEinheit`). */
  meineEinheit: string;
  /** The unit a new or deployed team is assigned to. */
  zielEinheit?: string;
  /**
   * `false` while neither devices nor names are needed: the inventory of a
   * group has several hundred documents.
   */
  loadInventory?: boolean;
}

/**
 * Dialogs, writes and derived lists around the teams of the monitoring.
 *
 * Shared by `UeberwachungPage` and the breathing apparatus widget of the
 * firecall dashboard: whatever is recorded there goes exactly the same way,
 * including diary entry, warning schedule and push registration.
 */
export default function useTruppDialogs({
  firecallId,
  trupps,
  jetzt,
  meineEinheit,
  zielEinheit,
  loadInventory = true,
}: UseTruppDialogsArgs) {
  const t = useTranslations('atemschutz');
  const tCommon = useTranslations('common');
  const firecall = useFirecall();
  const fleet = useOwnFleet();
  const { displayName, email } = useFirebaseLogin();
  const registerMessaging = useRegisterMessaging();
  const { vehicles, tacticalUnits } = useVehicles();
  // Trupps, deren letzte Änderung (etwa eine Druckabfrage) erst auf dem Gerät
  // liegt — für das Synchronisations-Symbol an der Karte.
  const pendingTruppIds = usePendingDocIds(
    !!firecallId && firecallId !== 'unknown'
      ? [FIRECALL_COLLECTION_ID, firecallId, ATEMSCHUTZ_TRUPP_COLLECTION_ID]
      : null,
  );
  const [dialog, setDialog] = useState<TruppDialogState>();

  const groupId = firecall?.group;
  const searchGroupIds = useAtemschutzSearchGroupIds(groupId);
  const { flaschen, activeGeraete, feuerwehren } = useAtemschutzGeraete(
    loadInventory || dialog ? searchGroupIds : NO_GROUPS,
  );

  const suggestions = useAtemschutzPersonSuggestions(groupId, {
    trupps: trupps,
    asspLeiter: firecall?.asspLeiter,
    asspFuellpersonal: firecall?.asspFuellpersonal,
  });

  const defaultFeuerwehr = ownFeuerwehr(useGroupFeuerwehrName(groupId), feuerwehren);

  // Der Gerätesatz, mit dem gerechnet wird, solange am Trupp keiner steht —
  // abgelesen aus dem eigenen Flaschenbestand.
  const vorgabe = useMemo(() => vorgabeGeraetesatz(flaschen), [flaschen]);

  /** Fahrzeuge und taktische Einheiten des Einsatzes. */
  const bekannteEinheiten = useMemo(() => {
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
    for (const e of tacticalUnits) add(e.name);
    return namen;
  }, [vehicles, tacticalUnits, fleet]);

  /**
   * Die Einheiten zur Wahl und als Vorschlag: die am Trupp vergebenen *und* die
   * Fahrzeuge des Einsatzes. Nur die vergebenen wären beim ersten Trupp eine
   * leere Liste — genau dann, wenn die Einheit zu wählen ist.
   */
  const einheiten = useMemo(
    () =>
      einheitOptionen({
        trupps,
        bekannt: bekannteEinheiten,
        gewaehlt: meineEinheit,
      }),
    [bekannteEinheiten, meineEinheit, trupps],
  );

  // Erst nach dem Einsatzauftrag den Push-Token holen: Der Browser fragt dabei
  // nach der Erlaubnis, und die Frage soll zu einer Handlung gehören, die sie
  // erklärt.
  const onEntsendet = useCallback(() => {
    void registerMessaging().catch((err) => {
      console.warn('Push-Registrierung fehlgeschlagen', err);
    });
  }, [registerMessaging]);
  const truppActions = useTruppActions(firecallId, { onEntsendet });
  const { actorNow, planeWarnung } = truppActions;

  const createTeam = useCallback(
    (input: TruppInput) => truppActions.anlegen(withTruppName(input, trupps)),
    [truppActions, trupps],
  );

  const handleCreate = useCallback(
    async (input: TruppInput) => {
      await createTeam(input);
      // Whoever creates a team here monitors it from now on and needs the
      // warnings; without a takeover nothing else would register the push token.
      void registerMessaging().catch((err) => {
        console.warn('Push-Registrierung fehlgeschlagen', err);
      });
    },
    [createTeam, registerMessaging],
  );

  /**
   * Goes on with the team as it was written, not with the one from the
   * listener. The clock starts only when the start dialog is confirmed; if it
   * is cancelled, the team stays ready. The push token follows with the start.
   */
  const handleCreateAndStart = useCallback(
    async (input: TruppInput) => {
      const trupp = await createTeam(input);
      setDialog(
        trupp && {
          art: 'einsatzauftrag',
          // A unit cleared in the first dialog must not be preselected again.
          trupp: { ...trupp, entsendetAn: trupp.entsendetAn ?? '' },
          justCreated: true,
        },
      );
    },
    [createTeam],
  );

  const handleUebernahme = useCallback(
    async (trupp: AtemschutzTrupp, input: UeberwachungEingabe) => {
      if (!trupp.id) return;
      const stamp = actorNow();
      await updateUeberwachung(
        firecallId,
        trupp.id,
        uebernahmePatch({
          trupp,
          jetzt: stamp.now,
          uid: stamp.userId,
          ueberwachtVon: input.ueberwachtVon,
          einsatzziel: input.einsatzziel,
          auftrag: input.auftrag,
          entsendetAn: input.entsendetAn,
          feuerwehr: input.feuerwehr,
          truppName: input.truppName,
          mitglieder: input.mitglieder,
          umbenennungen: input.umbenennungen,
          paTyp: input.paTyp,
          satz: input.satz,
        }),
        stamp,
      );
      // Erst hier den Push-Token holen und nicht beim Laden der Seite: Der
      // Browser fragt dabei nach der Erlaubnis für Benachrichtigungen, und
      // diese Frage soll zu einer Handlung gehören, die sie erklärt.
      void registerMessaging().catch((err) => {
        console.warn('Push-Registrierung fehlgeschlagen', err);
      });
      // Ein anderer Gerätesatz heißt eine andere rechnerische Einsatzdauer und
      // damit andere Fristen.
      await planeWarnung(trupp.id);
    },
    [actorNow, firecallId, planeWarnung, registerMessaging],
  );


  /*
   * Korrekturen am Druckverlauf. Kein Tagebucheintrag — was dort steht, ist
   * geschrieben und wird nicht nachgezogen. Aber neu planen: Ein berichtigter
   * Druck oder eine berichtigte Zeit verschiebt Prognose und Fristen genauso
   * wie eine neue Meldung.
   */
  const handleEditAbfrage = useCallback(
    async (trupp: AtemschutzTrupp, previous: Druckabfrage, input: DruckabfrageInput) => {
      if (!trupp.id) return;
      const stamp = actorNow();
      const next = editDruckabfrage(previous, input, {
        uid: stamp.userId,
        jetzt: stamp.now,
      });
      await replaceDruckabfrage(firecallId, trupp.id, previous, next, stamp);
      await planeWarnung(trupp.id);
    },
    [actorNow, firecallId, planeWarnung],
  );

  const handleDeleteAbfrage = useCallback(
    async (trupp: AtemschutzTrupp, abfrage: Druckabfrage) => {
      if (!trupp.id) return;
      await deleteDruckabfrage(firecallId, trupp.id, abfrage, actorNow());
      await planeWarnung(trupp.id);
    },
    [actorNow, firecallId, planeWarnung],
  );

  const handleEditEvent = useCallback(
    async (trupp: AtemschutzTrupp, event: TruppEvent, input: TruppEventInput) => {
      if (!trupp.id) return;
      await updateTruppEvent(firecallId, trupp.id, event, input, actorNow());
      await planeWarnung(trupp.id);
    },
    [actorNow, firecallId, planeWarnung],
  );

  const handleGeraete = useCallback(
    async (trupp: AtemschutzTrupp, truppGeraete: TruppGeraet[]) => {
      if (!trupp.id) return;
      await updateUeberwachung(
        firecallId,
        trupp.id,
        // Bereinigt, weil Firestore `undefined` auch innerhalb der Objekte
        // eines Arrays ablehnt — ein geleertes Namensfeld im Dialog ließe sonst
        // den ganzen Schreibvorgang scheitern.
        { truppGeraete: sanitizeTruppGeraete(truppGeraete) },
        actorNow(),
      );
    },
    [actorNow, firecallId],
  );


  /** Everything `UeberwachungCard` needs to act on a team. */
  const cardHandlers = (trupp: AtemschutzTrupp): TruppCardHandlers => ({
    onUebernehmen: () => setDialog({ art: 'ueberwachung', trupp }),
    onBearbeiten: () => setDialog({ art: 'ueberwachung', trupp }),
    onDruckabfrage: () => setDialog({ art: 'druckabfrage', trupp }),
    onGeraete: () => setDialog({ art: 'geraete', trupp }),
    onEinsatzauftrag: () => setDialog({ art: 'einsatzauftrag', trupp }),
    onRueckkehr: () => setDialog({ art: 'rueckkehr', trupp }),
    onDismiss: () => setDialog({ art: 'dismiss', trupp }),
    onEreignis: (ereignis) => setDialog({ art: 'druckabfrage', trupp, ereignis }),
    onBereitZumAbmarsch: () =>
      void truppActions.bereitZumAbmarsch(trupp).catch(ignoreTransition),
    onAnSammelplatz: () =>
      void truppActions.anSammelplatz(trupp).catch(ignoreTransition),
    onEditAbfrage: (abfrage) =>
      setDialog({ art: 'abfrageBearbeiten', trupp, abfrage }),
    onEditEvent: (event) =>
      setDialog({ art: 'ereignisBearbeiten', trupp, event }),
    pendingSync: !!trupp.id && pendingTruppIds.has(trupp.id),
  });

  const dialogs = (
    <>
      {dialog?.art === 'trupp' && (
        <TruppDialog
          open
          feuerwehren={feuerwehren}
          defaultName={nextTruppName(trupps)}
          defaultFeuerwehr={defaultFeuerwehr}
          personSuggestions={suggestions}
          // Anders als am Sammelplatz: Wer den Trupp bei seiner eigenen Einheit
          // erfasst, weiß in derselben Sekunde, zu welcher er gehört.
          einheitVorschlaege={einheiten}
          einheitVorgabe={zielEinheit}
          onClose={() => setDialog(undefined)}
          onSave={handleCreate}
          onSaveAndStart={handleCreateAndStart}
        />
      )}

      {dialog?.art === 'ueberwachung' && (
        <UeberwachungDialog
          key={dialog.trupp.id}
          open
          trupp={dialog.trupp}
          vorgabe={vorgabe}
          personSuggestions={dedupePersonNames([
            ...dialog.trupp.mitglieder,
            displayName ?? email ?? '',
            ...suggestions,
          ])}
          feuerwehren={feuerwehren}
          einheitVorschlaege={einheiten}
          istUebernahme={!dialog.trupp.ueberwachungSeit}
          onClose={() => setDialog(undefined)}
          onSave={(input) => handleUebernahme(dialog.trupp, input)}
        />
      )}

      {dialog?.art === 'druckabfrage' && (
        <DruckabfrageDialog
          key={dialog.trupp.id}
          open
          trupp={dialog.trupp}
          ereignis={dialog.ereignis}
          vermuteterDruck={berechneStand(dialog.trupp, jetzt, { vorgabe })?.vermuteterDruck}
          zielMeldungFehlt={
            !sortierteAbfragen(dialog.trupp).some((a) => a.amZiel)
          }
          rueckzugGemeldet={sortierteAbfragen(dialog.trupp).some(
            (a) => a.rueckzug,
          )}
          onClose={() => setDialog(undefined)}
          onSave={(input) =>
            truppActions
              .druckabfrage(dialog.trupp, input)
              .catch(ignoreTransition)
          }
        />
      )}

      {dialog?.art === 'geraete' && (
        <TruppGeraeteDialog
          key={dialog.trupp.id}
          open
          trupp={dialog.trupp}
          geraete={activeGeraete}
          onClose={() => setDialog(undefined)}
          onSave={(geraete) => handleGeraete(dialog.trupp, geraete)}
        />
      )}

      {dialog?.art === 'einsatzauftrag' && (
        <EinsatzauftragDialog
          key={`${dialog.trupp.id}-auftrag`}
          open
          trupp={dialog.trupp}
          einheitVorschlaege={einheiten}
          personSuggestions={dedupePersonNames([
            ...dialog.trupp.mitglieder,
            displayName ?? email ?? '',
            ...suggestions,
          ])}
          einheitVorgabe={zielEinheit}
          focusPressure={dialog.justCreated}
          onClose={() => setDialog(undefined)}
          onSave={(eingabe) =>
            truppActions.einsatzauftrag(dialog.trupp, eingabe).catch(ignoreTransition)
          }
        />
      )}

      {dialog?.art === 'dismiss' && (
        <ConfirmDialog
          title={t('ueberwachung.actions.dismiss')}
          text={t('ueberwachung.dismissConfirm', { trupp: truppLabel(dialog.trupp) })}
          yes={tCommon('yes')}
          no={tCommon('no')}
          onConfirm={(confirmed) => {
            if (confirmed) void truppActions.dismiss(dialog.trupp).catch(ignoreTransition);
            setDialog(undefined);
          }}
        />
      )}

      {dialog?.art === 'rueckkehr' && (
        <TruppZeitDialog
          key={`${dialog.trupp.id}-rueckkehr`}
          open
          onClose={() => setDialog(undefined)}
          onConfirm={(patch) =>
            truppActions.rueckkehr(dialog.trupp, patch).catch(ignoreTransition)
          }
        />
      )}

      {dialog?.art === 'abfrageBearbeiten' && (
        <DruckabfrageDialog
          key={`${dialog.trupp.id}-${dialog.abfrage.zeitpunkt}-bearbeiten`}
          open
          trupp={dialog.trupp}
          abfrage={dialog.abfrage}
          zielMeldungFehlt={
            !sortierteAbfragen(dialog.trupp).some((a) => a.amZiel)
          }
          rueckzugGemeldet={sortierteAbfragen(dialog.trupp).some(
            (a) => a.rueckzug,
          )}
          onClose={() => setDialog(undefined)}
          onSave={(input) =>
            handleEditAbfrage(dialog.trupp, dialog.abfrage, input)
          }
          onDelete={() => handleDeleteAbfrage(dialog.trupp, dialog.abfrage)}
        />
      )}

      {dialog?.art === 'ereignisBearbeiten' && (
        <TruppEventDialog
          key={`${dialog.trupp.id}-${dialog.event}-bearbeiten`}
          open
          trupp={dialog.trupp}
          event={dialog.event}
          onClose={() => setDialog(undefined)}
          onSave={(input) => handleEditEvent(dialog.trupp, dialog.event, input)}
        />
      )}
    </>
  );

  return {
    openDialog: setDialog,
    dialogs,
    cardHandlers,
    einheiten,
    vorgabe,
    truppActions,
  };
}
