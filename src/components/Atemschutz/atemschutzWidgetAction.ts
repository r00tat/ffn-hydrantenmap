'use client';

import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef } from 'react';
import {
  ATEMSCHUTZ_TRUPP_COLLECTION_ID,
  hasReportAt,
  MAX_DRUCK_BAR,
  rueckkehrPatch,
  truppLabel,
  validateDruckabfrage,
  withTruppName,
  type AtemschutzTrupp,
  type DruckabfrageInput,
  type TruppInput,
} from '../../common/atemschutz';
import {
  ATEMSCHUTZ_WIDGET_ACTIONS,
  type AtemschutzWidgetAction,
  type WidgetActionRequest,
} from '../../common/widgetAction';
import { useFirecallId } from '../../hooks/useFirecall';
import { useFirecallFeature } from '../../hooks/useFeature';
import useFirecallWriteAccess from '../../hooks/useFirecallWriteAccess';
import { firestore } from '../firebase/firebase';
import { FIRECALL_COLLECTION_ID } from '../firebase/firestore';
import useTruppActions, { TransitionError } from './useTruppActions';

/**
 * So lange wartet ein Auftrag darauf, dass die App ihren Einsatz kennt. Beim
 * Kaltstart über den Rückfall (App war zu) lädt `FirecallProvider` den
 * gewählten Einsatz erst nach dem ersten Render.
 */
export const FIRECALL_WAIT_MS = 10_000;
const FIRECALL_POLL_MS = 100;

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/**
 * Führt Aufträge der Atemschutz-Popups am Startbildschirm aus — mit denselben
 * Funktionen wie die Dialoge der Überwachung (`useTruppActions`), also mit
 * Tagebuch, Termin der Warnung und lokalem Schreiben (offline nachgeholt).
 *
 * Geprüft wird wie an der Karte: Der Auftrag muss zum in der App gewählten
 * Einsatz gehören, der Trupp muss die jüngste Bereitstellung sein, und die
 * Aktion muss zu seinem Status passen. Die Texte der Fehler sieht das Popup
 * bzw. die Snackbar.
 */
export default function useAtemschutzWidgetAction() {
  const t = useTranslations('widgetAction');
  const tAtemschutz = useTranslations('atemschutz');
  const firecallId = useFirecallId();
  const canWrite = useFirecallWriteAccess();
  const hasFeature = useFirecallFeature('atemschutz');
  const actions = useTruppActions(firecallId);

  // Über einen Ref statt als Abhängigkeit: Der Runner hält den Handler, und ein
  // Auftrag, der auf den Einsatz wartet, soll den Stand nach dem Laden sehen.
  const latest = useRef({ firecallId, canWrite, hasFeature, actions, t, tAtemschutz });
  useEffect(() => {
    latest.current = { firecallId, canWrite, hasFeature, actions, t, tAtemschutz };
  });

  return useCallback(async (request: WidgetActionRequest): Promise<{ label: string }> => {
    for (
      let waited = 0;
      latest.current.firecallId === 'unknown' && waited < FIRECALL_WAIT_MS;
      waited += FIRECALL_POLL_MS
    ) {
      await sleep(FIRECALL_POLL_MS);
    }
    const { firecallId: current, canWrite: writable, actions: run, t: tw, tAtemschutz: ta } =
      latest.current;

    if (request.firecallId !== current) throw new Error(tw('wrongFirecall'));
    // Der Runner gibt nur Aufträge des Typs `atemschutz` hierher; die Prüfung
    // engt die Aktion für die Nachrichtenschlüssel ein.
    if (!(ATEMSCHUTZ_WIDGET_ACTIONS as readonly string[]).includes(request.action)) {
      throw new Error(tw('invalid'));
    }
    const action = request.action as AtemschutzWidgetAction;
    if (!writable) throw new Error(tw('atemschutz.readOnly'));

    if (action === 'anlegen') {
      if (!latest.current.hasFeature) throw new Error(tw('featureDisabled'));
      const v = request.values;
      const loadTeams = async () => {
        const teams = collection(firestore, FIRECALL_COLLECTION_ID, current, ATEMSCHUTZ_TRUPP_COLLECTION_ID);
        return (await getDocs(teams)).docs.map((d) => ({ ...(d.data() as AtemschutzTrupp), id: d.id }));
      };
      if (v.quick) {
        const existing = await loadTeams();
        // The server may have been faster than this page (docs/wear-os.md).
        const known = existing.find((e) => e.id === request.id);
        const name = known ? truppLabel(known) : await run.createQuick(request.id, existing);
        return { label: tw('atemschutz.anlegen', { trupp: name }) };
      }
      const entered: TruppInput = {
        truppName: v.truppName,
        feuerwehr: v.feuerwehr ?? '',
        mitglieder: v.mitglieder ?? [],
        entsendetAn: v.entsendetAn,
      };
      // Nothing is mandatory; only the number of a nameless team needs the others.
      const input = entered.truppName?.trim() ? entered : withTruppName(entered, await loadTeams());
      await run.anlegen(input);
      return {
        label: tw('atemschutz.anlegen', {
          trupp: truppLabel({ feuerwehr: input.feuerwehr.trim(), truppName: input.truppName?.trim() }),
        }),
      };
    }

    const col = collection(firestore, FIRECALL_COLLECTION_ID, current, ATEMSCHUTZ_TRUPP_COLLECTION_ID);
    // Offline liefern beide Abfragen aus dem lokalen Cache.
    const snap = await getDoc(doc(col, request.targetId));
    if (!snap.exists()) throw new Error(tw('atemschutz.notFound'));
    const trupp: AtemschutzTrupp = { ...(snap.data() as AtemschutzTrupp), id: snap.id };
    if (trupp.truppKey) {
      const same = await getDocs(query(col, where('truppKey', '==', trupp.truppKey)));
      const newer = same.docs.some(
        (d) => ((d.data() as AtemschutzTrupp).laufendeNummer ?? 0) > (trupp.laufendeNummer ?? 0),
      );
      if (newer) throw new Error(tw('atemschutz.notCurrent'));
    }

    const v = request.values;
    if (v.zeitpunkt !== undefined && !Number.isFinite(Date.parse(v.zeitpunkt))) {
      throw new Error(tw('invalid'));
    }
    if (v.druck !== undefined && (v.druck < 0 || v.druck > MAX_DRUCK_BAR)) {
      throw new Error(tw('atemschutz.druckInvalid', { max: MAX_DRUCK_BAR }));
    }
    const zeitpunkt = v.zeitpunkt
      ? new Date(v.zeitpunkt).toISOString()
      : new Date().toISOString();

    try {
      switch (action) {
        case 'druckabfrage': {
          const input: DruckabfrageInput = {
            druck: v.druck,
            amZiel: v.amZiel,
            rueckzug: v.rueckzug,
            ...(v.pause ? { pause: v.pause } : {}),
            bemerkung: v.bemerkung,
            zeitpunkt,
            // Wie der Dialog: Ankunft und Rückzug gehen immer ins Tagebuch. Das
            // Popup hat keinen Haken dafür — wer dort eine Bemerkung tippt,
            // meldet etwas, und das gehört ins Tagebuch.
            tagebuch: !!(v.amZiel || v.rueckzug || v.bemerkung?.trim()),
          };
          const fehler = validateDruckabfrage(input);
          if (fehler.includes('leereMeldung')) throw new Error(tw('atemschutz.leereMeldung'));
          if (fehler.length > 0) {
            throw new Error(tw('atemschutz.druckInvalid', { max: MAX_DRUCK_BAR }));
          }
          // The watch falls back to the server when this page answers late
          // (docs/wear-os.md); the report must not be recorded twice.
          if (!hasReportAt(trupp, zeitpunkt)) await run.druckabfrage(trupp, input);
          break;
        }
        case 'abmarsch':
          // Vorbelegung wie im EinsatzauftragDialog: was am Trupp steht.
          await run.einsatzauftrag(trupp, {
            entsendetAn: trupp.entsendetAn ?? '',
            auftrag: v.auftrag ?? trupp.auftrag ?? '',
            einsatzziel: v.einsatzziel ?? trupp.einsatzziel ?? '',
            ueberwachtVon: trupp.ueberwachtVon ?? '',
            abmarschZeit: zeitpunkt,
            druckAbmarsch: v.druck,
          });
          break;
        case 'rueckkehr':
          await run.rueckkehr(
            trupp,
            rueckkehrPatch({ rueckkehrZeit: zeitpunkt, druckRueckkehr: v.druck }),
          );
          break;
        case 'bereit':
          await run.bereitZumAbmarsch(trupp);
          break;
        case 'beenden':
          await run.dismiss(trupp);
          break;
        case 'assp':
          await run.anSammelplatz(trupp);
          break;
      }
    } catch (err) {
      if (err instanceof TransitionError) {
        throw new Error(tw('atemschutz.status', { status: ta(`ueberwachung.status.${err.status}`) }));
      }
      throw err;
    }
    return { label: tw(`atemschutz.${action}`, { trupp: truppLabel(trupp) }) };
  }, []);
}
