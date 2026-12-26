import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';
import { createTranslator } from 'next-intl';
import messages from '../../../messages/de.json';
import { ApiException } from '../../app/api/errors';
import {
  ATEMSCHUTZ_TRUPP_COLLECTION_ID,
  MAX_DRUCK_BAR,
  buildDruckabfrage,
  canTransition,
  handoverPatch,
  entsendePatch,
  hasReportAt,
  mitUeberwachungsUid,
  naechsteZuteilung,
  quickTrupp,
  rueckkehrPatch,
  tagebuchVermerk,
  truppLabel,
  validateDruckabfrage,
  type AtemschutzTrupp,
  type Druckabfrage,
  type NeueBereitstellung,
} from '../../common/atemschutz';
import { sortierteAbfragen } from '../../common/atemschutzUeberwachung';
import { sanitizeAuditValue } from '../../common/auditAction';
import type { AtemschutzWidgetAction, WidgetActionRequest } from '../../common/widgetAction';
import {
  buildTruppDiaryEntry,
  truppDiaryLabels,
  type TagebuchAnlass,
} from '../../components/Atemschutz/truppDiaryEntry';
import {
  FIRECALL_AUDITLOG_COLLECTION_ID,
  FIRECALL_COLLECTION_ID,
  FIRECALL_ITEMS_COLLECTION_ID,
} from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';
import { sendAtemschutzWidgetUpdate } from '../widgets/atemschutzWidgetUpdate';
import { planeUeberwachungTask } from './ueberwachungTasks';

/**
 * Server side of the team actions of the watch (docs/wear-os.md), used when the
 * page on the phone does not answer. It does what `useTruppActions` does in the
 * page, from the same pure functions. The texts are German, like those of the
 * warnings: the server does not know the language of the device.
 */

const t = createTranslator({ locale: 'de', messages, namespace: 'widgetAction' });
const tAtemschutz = createTranslator({ locale: 'de', messages, namespace: 'atemschutz' });

function reject(message: string): never {
  throw new ApiException(message, { status: 409 });
}

export interface TruppActionPlan {
  /** Fields of the existing team; nothing to do if everything is missing. */
  patch?: Partial<AtemschutzTrupp>;
  report?: Druckabfrage;
  /** The next deployment of the same team. */
  next?: NeueBereitstellung;
  diary: TagebuchAnlass[];
}

/** Throws an `ApiException` with a text for the watch if the action does not fit. */
export function planTruppAction(
  request: WidgetActionRequest,
  trupp: AtemschutzTrupp,
  uid: string,
  now: string,
): TruppActionPlan {
  const v = request.values;
  if (v.zeitpunkt !== undefined && !Number.isFinite(Date.parse(v.zeitpunkt))) reject(t('invalid'));
  if (v.druck !== undefined && (v.druck < 0 || v.druck > MAX_DRUCK_BAR)) {
    reject(t('atemschutz.druckInvalid', { max: MAX_DRUCK_BAR }));
  }
  const time = v.zeitpunkt ? new Date(v.zeitpunkt).toISOString() : now;
  const wrongStatus = () =>
    reject(t('atemschutz.status', { status: tAtemschutz(`ueberwachung.status.${trupp.status}`) }));

  switch (request.action) {
    case 'druckabfrage': {
      const input = {
        druck: v.druck,
        amZiel: v.amZiel,
        rueckzug: v.rueckzug,
        pause: v.pause,
        bemerkung: v.bemerkung,
        zeitpunkt: time,
      };
      if (validateDruckabfrage(input).length > 0) reject(t('atemschutz.leereMeldung'));
      if (hasReportAt(trupp, time)) return { diary: [] };
      if (trupp.status !== 'imEinsatz') wrongStatus();
      const report = buildDruckabfrage(input, { uid, jetzt: now });
      const before = sortierteAbfragen(trupp);
      const diary: TagebuchAnlass[] = [];
      if (report.amZiel && !before.some((a) => a.amZiel)) diary.push('amZiel');
      if (report.rueckzug && !before.some((a) => a.rueckzug)) diary.push('rueckzug');
      if (diary.length === 0 && (report.amZiel || report.rueckzug || report.bemerkung)) {
        diary.push('meldung');
      }
      return {
        report,
        patch: { ueberwachungUids: mitUeberwachungsUid(trupp.ueberwachungUids, uid) },
        diary,
      };
    }
    case 'abmarsch':
      // The page may have carried out the same request just before.
      if (trupp.status === 'imEinsatz' && trupp.abmarschZeit === time) return { diary: [] };
      if (!canTransition(trupp.status, 'imEinsatz')) wrongStatus();
      return {
        patch: entsendePatch({
          trupp,
          uid,
          entsendetAn: trupp.entsendetAn ?? '',
          auftrag: v.auftrag ?? trupp.auftrag ?? '',
          einsatzziel: v.einsatzziel ?? trupp.einsatzziel ?? '',
          ueberwachtVon: trupp.ueberwachtVon ?? '',
          abmarschZeit: time,
          druckAbmarsch: v.druck,
        }),
        diary: ['auftrag'],
      };
    case 'rueckkehr':
      if (trupp.status === 'zurueck' && trupp.rueckkehrZeit === time) return { diary: [] };
      if (!canTransition(trupp.status, 'zurueck')) wrongStatus();
      return {
        patch: rueckkehrPatch({ rueckkehrZeit: time, druckRueckkehr: v.druck }),
        diary: trupp.status === 'imEinsatz' ? ['rueckkehr'] : [],
      };
    case 'bereit':
      if (trupp.status !== 'zurueck' || trupp.ueberwachungBis) wrongStatus();
      return { next: naechsteZuteilung({ vorherige: trupp, jetzt: now, uid }), diary: [] };
    case 'beenden':
      if (trupp.status === 'abgemeldet') return { diary: [] };
      if (!canTransition(trupp.status, 'abgemeldet')) wrongStatus();
      return { patch: { status: 'abgemeldet' }, diary: [] };
    case 'assp': {
      const patch = handoverPatch(trupp, now);
      // Already there: the page may have been faster.
      if (!patch && trupp.status === 'imEinsatz') wrongStatus();
      return { patch, diary: [] };
    }
    default:
      return reject(t('invalid'));
  }
}

/** The caller has checked the access to the firecall. Returns the confirmation. */
export async function runTruppAction(
  request: WidgetActionRequest,
  user: { uid: string; email?: string },
): Promise<string> {
  const firecall = firestore.collection(FIRECALL_COLLECTION_ID).doc(request.firecallId);
  const trupps = firecall.collection(ATEMSCHUTZ_TRUPP_COLLECTION_ID);
  const now = new Date().toISOString();

  const changed = await firestore.runTransaction(async (transaction) => {
    if (request.action === 'anlegen') {
      const existing = await transaction.get(trupps);
      // The page may have carried out the same request just before.
      const known = existing.docs.find((d) => d.id === request.id);
      const trupp = known
        ? (known.data() as AtemschutzTrupp)
        : quickTrupp(
            existing.docs.map((d) => d.data() as AtemschutzTrupp),
            { userId: user.uid, now },
          );
      if (!known) {
        transaction.set(trupps.doc(request.id), {
          ...trupp,
          createdAt: now,
          createdBy: user.uid,
          updatedAt: now,
          updatedBy: user.uid,
        });
      }
      return { id: request.id, label: truppLabel(trupp) };
    }
    const ref = trupps.doc(request.targetId);
    const snap = await transaction.get(ref);
    if (!snap.exists) reject(t('atemschutz.notFound'));
    const trupp = { ...(snap.data() as AtemschutzTrupp), id: snap.id };
    if (trupp.truppKey) {
      const same = await transaction.get(trupps.where('truppKey', '==', trupp.truppKey));
      const newer = same.docs.some(
        (d) => ((d.data() as AtemschutzTrupp).laufendeNummer ?? 0) > (trupp.laufendeNummer ?? 0),
      );
      if (newer) reject(t('atemschutz.notCurrent'));
    }

    const plan = planTruppAction(request, trupp, user.uid, now);
    const stamp = { updatedAt: now, updatedBy: user.uid };
    let changedRef = ref;
    if (plan.next) {
      changedRef = trupps.doc();
      transaction.set(changedRef, {
        ...plan.next,
        createdAt: now,
        createdBy: user.uid,
        ...stamp,
      });
    }
    const after = { ...trupp, ...plan.patch };
    const entries = plan.diary.filter(
      (occasion) => occasion === 'meldung' || !trupp.tagebuch?.[occasion],
    );
    if (plan.patch) {
      transaction.update(ref, {
        ...plan.patch,
        ...(plan.report ? { abfragen: FieldValue.arrayUnion(plan.report) } : {}),
        ...Object.assign(
          {},
          ...entries.map((occasion) => (occasion === 'meldung' ? {} : tagebuchVermerk(occasion, now))),
        ),
        ...stamp,
      });
    }
    for (const occasion of entries) {
      const entry = {
        ...buildTruppDiaryEntry({
          anlass: occasion,
          trupp: after,
          abfrage: plan.report,
          zeitpunkt: plan.report?.zeitpunkt ?? now,
          labels: truppDiaryLabels(tAtemschutz),
        }),
        created: now,
        creator: user.email ?? user.uid,
        zIndex: Date.parse(now),
      };
      const item = firecall.collection(FIRECALL_ITEMS_COLLECTION_ID).doc();
      transaction.set(item, entry);
      transaction.set(
        firecall.collection(FIRECALL_AUDITLOG_COLLECTION_ID).doc(),
        sanitizeAuditValue({
          action: 'create',
          elementType: 'diary',
          elementId: item.id,
          elementName: entry.name,
          newValue: entry,
          timestamp: now,
          user: user.email ?? user.uid,
        }) as Record<string, unknown>,
      );
    }
    return { id: changedRef.id, label: truppLabel(trupp) };
  });

  // What follows must not turn a saved report into an error.
  try {
    const fresh = await trupps.doc(changed.id).get();
    await planeUeberwachungTask({
      firecallId: request.firecallId,
      trupp: { ...(fresh.data() as AtemschutzTrupp), id: fresh.id },
    });
  } catch (err) {
    console.warn('planning the warning after a watch action failed', err);
  }
  await sendAtemschutzWidgetUpdate(request.firecallId);

  const action = request.action as AtemschutzWidgetAction;
  return t('saved', { label: t(`atemschutz.${action}`, { trupp: changed.label }) });
}
