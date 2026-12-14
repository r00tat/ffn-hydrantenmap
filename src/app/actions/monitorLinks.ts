'use server';
import 'server-only';

import {
  MONITOR_LINK_COLLECTION_ID,
  MONITOR_NAME_MAX_LENGTH,
  MonitorLinkDoc,
  MonitorLinkSummary,
  normalizeMonitorLinkConfig,
} from '../../common/monitorLink';
import { USER_COLLECTION_ID } from '../../components/firebase/firestore';
import { getBaseUrl } from '../../server/auth/baseUrl';
import { userSessionCache } from '../../server/auth/userSessionCache';
import {
  generateShareLinkId,
  generateShareToken,
} from '../../server/fahrtenbuchShare/shareToken';
import { firebaseAuth, firestore } from '../../server/firebase/admin';
import { isMonitorToken } from '../../server/monitor/monitorSession';
import { setCustomClaimsForUser } from '../api/users/[uid]/updateUser';
import { actionPermissionRequired } from '../auth';

/**
 * Verwaltung der Monitor-Links einer Gruppe (docs/monitor-einbindung.md).
 * Recht: `gruppe.manage` — wer die Gruppe einrichtet, richtet auch die
 * Bildschirme im Feuerwehrhaus ein.
 */

export interface MonitorLinkListEntry extends MonitorLinkSummary {
  url: string;
}

export interface MonitorLinkInput {
  name: string;
  config: unknown;
}

export interface MonitorLinkUpdate {
  name?: string;
  config?: unknown;
  disabled?: boolean;
}

function linksRef() {
  return firestore.collection(MONITOR_LINK_COLLECTION_ID);
}

function cleanName(name: unknown): string {
  const value = typeof name === 'string' ? name.trim() : '';
  if (!value) throw new Error('Name fehlt');
  return value.slice(0, MONITOR_NAME_MAX_LENGTH);
}

async function monitorUrl(token: string) {
  return `${await getBaseUrl()}/monitor/${token}`;
}

async function toEntry(
  token: string,
  data: MonitorLinkDoc,
): Promise<MonitorLinkListEntry> {
  return {
    token,
    url: await monitorUrl(token),
    groupId: data.groupId,
    name: data.name,
    config: normalizeMonitorLinkConfig(data.config),
    disabled: !!data.disabled,
    createdAt: data.createdAt,
    createdByName: data.createdByName,
    updatedAt: data.updatedAt,
    lastSeenAt: data.lastSeenAt,
  };
}

/** Lädt einen Link und prüft das Recht in **seiner** Gruppe. */
async function loadManagedLink(token: string) {
  if (!isMonitorToken(token)) throw new Error('Unbekannter Monitor-Link');
  const ref = linksRef().doc(token);
  const snapshot = await ref.get();
  const data = snapshot.data() as MonitorLinkDoc | undefined;
  if (!snapshot.exists || !data?.groupId) {
    throw new Error('Unbekannter Monitor-Link');
  }
  const session = await actionPermissionRequired(data.groupId, 'gruppe.manage');
  return { ref, data, session };
}

export async function listMonitorLinks(
  groupId: string,
): Promise<MonitorLinkListEntry[]> {
  await actionPermissionRequired(groupId, 'gruppe.manage');
  const snapshot = await linksRef().where('groupId', '==', groupId).get();
  const entries = await Promise.all(
    snapshot.docs.map((doc) => toEntry(doc.id, doc.data() as MonitorLinkDoc)),
  );
  return entries.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

/**
 * Legt den Link samt eigenem Firebase-Benutzer an. Der Benutzer gehört keiner
 * Gruppe an und hat weder E-Mail noch Passwort; anmelden kann er sich nur über
 * ein Custom Token aus `openMonitorSession`, und auch dann nur als
 * Nur-Lese-Gast des aktuellen Einsatzes.
 */
export async function createMonitorLink(
  groupId: string,
  input: MonitorLinkInput,
): Promise<MonitorLinkListEntry> {
  const session = await actionPermissionRequired(groupId, 'gruppe.manage');
  const name = cleanName(input?.name);
  const config = normalizeMonitorLinkConfig(input?.config);
  const now = Date.now();
  const token = generateShareToken();
  const linkId = generateShareLinkId();

  const displayName = `Monitor ${name}`;
  const { uid } = await firebaseAuth.createUser({ displayName });
  await firestore.collection(USER_COLLECTION_ID).doc(uid).set({
    displayName,
    authorized: true,
    groups: ['allUsers'],
    isAdmin: false,
    // Kennzeichen, kein Geheimnis: Darüber erkennen die Liste der Einsatz-Gäste
    // und die Benutzerverwaltung den Monitor.
    monitorLinkId: linkId,
    monitorGroupId: groupId,
    createdAt: now,
  });
  await setCustomClaimsForUser(uid, {
    groups: ['allUsers'],
    isAdmin: false,
    authorized: true,
  });

  const data: MonitorLinkDoc = {
    groupId,
    name,
    config,
    disabled: false,
    monitorUid: uid,
    createdAt: now,
    createdBy: session.user.id,
    createdByName: session.user.name ?? '',
  };
  await linksRef().doc(token).set(data);
  return toEntry(token, data);
}

export async function updateMonitorLink(
  token: string,
  update: MonitorLinkUpdate,
): Promise<MonitorLinkListEntry> {
  const { ref, data } = await loadManagedLink(token);
  const changes: Record<string, unknown> = { updatedAt: Date.now() };
  if (update.name !== undefined) changes.name = cleanName(update.name);
  if (update.config !== undefined) {
    changes.config = normalizeMonitorLinkConfig(update.config);
  }

  if (update.disabled !== undefined && update.disabled !== !!data.disabled) {
    const disabled = update.disabled;
    changes.disabled = disabled;
    // Der nächste Abruf schaltet den Einsatz neu frei; bis dahin hat der
    // Monitor-Benutzer keinen.
    changes.grantedFirecallId = null;
    changes.grantedUntil = 0;
    await firebaseAuth.updateUser(data.monitorUid, { disabled });
    if (disabled) await firebaseAuth.revokeRefreshTokens(data.monitorUid);
    await firestore
      .collection(USER_COLLECTION_ID)
      .doc(data.monitorUid)
      .set({ authorized: !disabled }, { merge: true });
    await setCustomClaimsForUser(data.monitorUid, {
      groups: ['allUsers'],
      isAdmin: false,
      authorized: !disabled,
    });
    userSessionCache.invalidate(data.monitorUid);
  }

  await ref.update(changes);
  return toEntry(token, { ...data, ...changes } as MonitorLinkDoc);
}

export async function deleteMonitorLink(token: string): Promise<void> {
  const { ref, data } = await loadManagedLink(token);
  await ref.delete();
  await firestore.collection(USER_COLLECTION_ID).doc(data.monitorUid).delete();
  try {
    await firebaseAuth.deleteUser(data.monitorUid);
  } catch (err) {
    // Schon von Hand gelöscht: Der Link ist weg, mehr ist nicht zu tun.
    console.warn(`monitor user ${data.monitorUid} not deleted`, err);
  }
  userSessionCache.invalidate(data.monitorUid);
}
