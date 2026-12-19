'use server';
import 'server-only';

import { CrewFunktionDef, toStoredCrewFunktionen } from '../../common/crewFunktionen';
import { crewFunktionenRef } from '../../server/groups/crewFunktionenStore';
import { actionPermissionRequired } from './permissionGuard';

export interface CrewFunktionenActionResult {
  success: boolean;
  error?: string;
}

/**
 * Funktionen der Besatzung einer Gruppe speichern (docs/monitor-einbindung.md,
 * „Funktionen der Besatzung"). `personal.manage` wie die übrigen Reiter der
 * Seite „Ausrückeordnung", auf der sie gepflegt werden — die Funktionen
 * gehören zur Einteilung. Die Liste kommt aus dem
 * Browser und wird hier bereinigt — Grundfunktionen bleiben immer erhalten.
 */
export async function saveCrewFunktionen(request: {
  groupId: string;
  funktionen: CrewFunktionDef[];
}): Promise<CrewFunktionenActionResult> {
  try {
    const { groupId, funktionen } = request;
    const session = await actionPermissionRequired(groupId, 'personal.manage');
    await crewFunktionenRef(groupId).set({
      funktionen: toStoredCrewFunktionen(Array.isArray(funktionen) ? funktionen : []),
      updatedAt: new Date().toISOString(),
      updatedBy: session.user.email ?? session.user.name ?? 'unbekannt',
    });
    return { success: true };
  } catch (err) {
    console.error('saveCrewFunktionen failed', err);
    return { success: false, error: 'saveFailed' };
  }
}
