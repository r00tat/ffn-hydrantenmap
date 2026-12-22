'use server';

import { actionUserAuthorizedForFirecall } from '../../app/auth';
import { sendZusagenWidgetUpdate } from '../../server/widgets/zusagenWidgetUpdate';
import { assertGroupFeature } from '../../server/groups/featureCheck';

/**
 * Schickt den Stand der Einteilung eines Einsatzes sofort an alle
 * Zusagen-Widgets seiner Gruppe (docs/startbildschirm.md, „Zusagen-Widget") —
 * nach einem Auftrag aus dem Widget und beim Knopf „Aktualisieren". Auslösen
 * darf nur ein Mitglied der Gruppe des Einsatzes (`requireGroupMember`): Der
 * Versand geht an alle Geräte der Gruppe, ein Einsatz-Gast soll ihn nicht
 * anstoßen können. Was jedes Gerät bekommt, prüft der Versand je Empfänger
 * (`widgetAccessFor`).
 */
export async function pushZusagenWidget(firecallId: string): Promise<void> {
  if (typeof firecallId !== 'string' || !firecallId || firecallId.includes('/')) {
    throw new Error('invalid firecall');
  }
  const firecall = await actionUserAuthorizedForFirecall(firecallId, { requireGroupMember: true });
  await assertGroupFeature(firecall.group, 'einteilung');
  await sendZusagenWidgetUpdate(firecallId);
}
