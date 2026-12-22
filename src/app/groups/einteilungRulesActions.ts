'use server';
import 'server-only';

import { sanitizeAppQualifications } from '../../common/crewProposal/appQualifications';
import {
  sanitizeDispatchOrders,
  type DispatchOrder,
} from '../../common/crewProposal/dispatchOrder';
import {
  sanitizePersonRanks,
  toStoredEinteilungRules,
  type EinteilungRules,
} from '../../common/crewProposal/einteilungRules';
import {
  buildQualificationCatalog,
  type QualificationCatalog,
} from '../../common/crewProposal/qualificationCatalog';
import { sanitizeHiddenRecipients } from '../../common/hiddenRecipients';
import { fetchBlaulichtSmsAlarmsCached } from '../../server/blaulichtsms/alarmCache';
import type { FirecallCrewSample } from '../../common/crewProposal/firecallSamples';
import {
  deleteField,
  einteilungRulesRef,
  loadFirecallCrewSamples,
  newBatch,
  personDocRef,
} from '../../server/groups/einteilungRulesStore';
import { actionPermissionRequired } from './permissionGuard';

/**
 * Einteilungsregeln und Rang der Personen (docs/einteilung-vorschlag.md).
 * Beides gehört zum Personal — `personal.manage`, wie die Pflege des
 * Personalstands selbst.
 */

export interface EinteilungActionResult {
  success: boolean;
  error?: string;
}

function editor(session: { user: { email?: string | null; name?: string | null } }): string {
  return session.user.email ?? session.user.name ?? 'unbekannt';
}

/** Regeln speichern; sie kommen aus dem Browser und werden hier bereinigt. */
export async function saveEinteilungRules(request: {
  groupId: string;
  rules: EinteilungRules;
}): Promise<EinteilungActionResult> {
  try {
    const { groupId, rules } = request;
    const session = await actionPermissionRequired(groupId, 'personal.manage', 'einteilung');
    // Nur Stufen und Fahrzeuge: die Ausrückeordnungen pflegt ein eigener
    // Reiter (`saveDispatchOrders`), ein älterer Stand hier darf sie nicht überschreiben.
    const { stages, vehicles } = toStoredEinteilungRules(rules);
    await einteilungRulesRef(groupId).set(
      { stages, vehicles, updatedAt: new Date().toISOString(), updatedBy: editor(session) },
      { merge: true },
    );
    return { success: true };
  } catch (err) {
    console.error('saveEinteilungRules failed', err);
    return { success: false, error: 'saveFailed' };
  }
}

/**
 * Nur die Ausrückeordnungen speichern, die übrigen Regeln bleiben unberührt —
 * sie werden in einem eigenen Reiter gepflegt. Eine leere Liste entfernt sie;
 * die frühere einzelne Reihenfolge (`vehicleOrder`) räumt jeder Aufruf ab.
 */
export async function saveDispatchOrders(request: {
  groupId: string;
  dispatchOrders: DispatchOrder[];
}): Promise<EinteilungActionResult> {
  try {
    const { groupId } = request;
    const session = await actionPermissionRequired(groupId, 'personal.manage', 'einteilung');
    // Bereinigt ohne `undefined`-Felder, also direkt schreibbar.
    const dispatchOrders = sanitizeDispatchOrders(request.dispatchOrders);
    await einteilungRulesRef(groupId).set(
      {
        dispatchOrders: dispatchOrders.length ? dispatchOrders : deleteField(),
        vehicleOrder: deleteField(),
        updatedAt: new Date().toISOString(),
        updatedBy: editor(session),
      },
      { merge: true },
    );
    return { success: true };
  } catch (err) {
    console.error('saveDispatchOrders failed', err);
    return { success: false, error: 'saveFailed' };
  }
}

/**
 * Ausgeblendete BlaulichtSMS-Empfänger (Tablets) speichern; die übrigen Regeln
 * bleiben unberührt. Eine leere Liste entfernt das Feld.
 */
export async function saveHiddenRecipients(request: {
  groupId: string;
  names: string[];
}): Promise<EinteilungActionResult> {
  try {
    const { groupId } = request;
    const session = await actionPermissionRequired(groupId, 'personal.manage', 'einteilung');
    const names = sanitizeHiddenRecipients(request.names);
    await einteilungRulesRef(groupId).set(
      {
        hiddenRecipients: names.length ? names : deleteField(),
        updatedAt: new Date().toISOString(),
        updatedBy: editor(session),
      },
      { merge: true },
    );
    return { success: true };
  } catch (err) {
    console.error('saveHiddenRecipients failed', err);
    return { success: false, error: 'saveFailed' };
  }
}

/**
 * Rang der Personen je Kürzel speichern, nur für die übergebenen Personen.
 * Kommen `zusatzQualifikationen` mit (Kürzel nur in der Einsatzkarte, etwa
 * TEC), werden sie ersetzt; fehlen sie, bleiben sie unverändert.
 */
export async function savePersonQualificationRanks(request: {
  groupId: string;
  ranks: {
    personId: string;
    qualifikationRang: Record<string, number>;
    zusatzQualifikationen?: string[];
  }[];
}): Promise<EinteilungActionResult> {
  try {
    const { groupId, ranks } = request;
    const session = await actionPermissionRequired(groupId, 'personal.manage', 'einteilung');
    const batch = newBatch();
    const now = new Date().toISOString();
    for (const entry of Array.isArray(ranks) ? ranks : []) {
      if (typeof entry?.personId !== 'string' || !entry.personId) continue;
      batch.update(personDocRef(groupId, entry.personId), {
        qualifikationRang: sanitizePersonRanks(entry.qualifikationRang),
        ...(entry.zusatzQualifikationen !== undefined && {
          zusatzQualifikationen: sanitizeAppQualifications(entry.zusatzQualifikationen),
        }),
        updatedAt: now,
        updatedBy: editor(session),
      });
    }
    await batch.commit();
    return { success: true };
  } catch (err) {
    console.error('savePersonQualificationRanks failed', err);
    return { success: false, error: 'saveFailed' };
  }
}

/**
 * Katalog der Qualifikationen und je Empfänger seine Kürzel, aus den Alarmen
 * des BlaulichtSMS-Dashboards. Ohne Zugangsdaten oder bei einem Fehler leer
 * mit `error`; die Verwaltung erlaubt dann Kürzel von Hand.
 */
export async function loadBlaulichtSmsQualifications(
  groupId: string,
): Promise<QualificationCatalog & { error?: string }> {
  await actionPermissionRequired(groupId, 'personal.manage', 'einteilung');
  try {
    return buildQualificationCatalog(await fetchBlaulichtSmsAlarmsCached(groupId));
  } catch (err) {
    console.warn('loadBlaulichtSmsQualifications failed', err);
    return { catalog: [], recipients: [], error: 'unavailable' };
  }
}

/** So viele vergangene Einsätze stehen im Testlauf zur Wahl. */
const MAX_FIRECALL_SAMPLES = 20;

/**
 * Vergangene Einsätze mit Einteilung für den Testlauf der Regeln. Die Kürzel
 * kombiniert der Browser mit dem aktuellen BlaulichtSMS-Stand
 * (`firecallToSample`).
 */
export async function loadFirecallSamples(
  groupId: string,
): Promise<{ firecalls: FirecallCrewSample[]; error?: string }> {
  await actionPermissionRequired(groupId, 'personal.manage', 'einteilung');
  try {
    return { firecalls: await loadFirecallCrewSamples(groupId, MAX_FIRECALL_SAMPLES) };
  } catch (err) {
    console.warn('loadFirecallSamples failed', err);
    return { firecalls: [], error: 'unavailable' };
  }
}
