import 'server-only';

import { FieldValue } from 'firebase-admin/firestore';
import { FAHRTENBUCH_PERSON_COLLECTION_ID } from '../../common/fahrtenbuch';
import { isFirecallGuest } from '../../common/firecallGuest';
import { PASSKEY_COLLECTION_ID } from '../../common/passkey';
import type { FirebaseUserInfo } from '../../common/users';
import {
  GROUP_COLLECTION_ID,
  USER_COLLECTION_ID,
  USER_SETTINGS_COLLECTION_ID,
} from '../../components/firebase/firestore';
import { firebaseAuth, firestore } from '../firebase/admin';
import {
  OAUTH_AUTH_CODES_COLLECTION_ID,
  OAUTH_CONSENTS_COLLECTION_ID,
  OAUTH_REFRESH_TOKENS_COLLECTION_ID,
} from '../oauth/types';
import { WIDGET_DEVICE_COLLECTION_ID } from '../widgets/widgetDevices';
import { userSessionCache } from './userSessionCache';

export type DeleteAccountRefusal = 'guest' | 'admin';

/** Collections whose documents belong to one account and name it in a field. */
const OWNED_DOCUMENTS: [collection: string, field: string][] = [
  [PASSKEY_COLLECTION_ID, 'uid'],
  [WIDGET_DEVICE_COLLECTION_ID, 'uid'],
  [OAUTH_REFRESH_TOKENS_COLLECTION_ID, 'userId'],
  [OAUTH_CONSENTS_COLLECTION_ID, 'userId'],
  [OAUTH_AUTH_CODES_COLLECTION_ID, 'userId'],
];

/** Firestore allows 500 writes in one batch. */
const BATCH_SIZE = 400;

async function deleteOwnedDocuments(
  collection: string,
  field: string,
  uid: string,
): Promise<void> {
  const { docs } = await firestore
    .collection(collection)
    .where(field, '==', uid)
    .get();
  for (let start = 0; start < docs.length; start += BATCH_SIZE) {
    const batch = firestore.batch();
    docs.slice(start, start + BATCH_SIZE).forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
}

/** The personnel entry belongs to the fire department, only the link goes. */
async function unlinkPersons(uid: string): Promise<void> {
  const groups = await firestore.collection(GROUP_COLLECTION_ID).get();
  await Promise.all(
    groups.docs.map(async (group) => {
      const persons = await group.ref
        .collection(FAHRTENBUCH_PERSON_COLLECTION_ID)
        .where('userIds', 'array-contains', uid)
        .get();
      await Promise.all(
        persons.docs.map((person) =>
          person.ref.update({ userIds: FieldValue.arrayRemove(uid) }),
        ),
      );
    }),
  );
}

/**
 * Deletes an account and everything that only serves it. Records made on duty
 * (diary, trips, breathing apparatus, clothing) stay: they document the work
 * of the fire department, see docs/auth-und-origins.md.
 *
 * Firebase Auth comes last. When a step before it fails, the user can still
 * sign in and try again; every step may run twice.
 */
export async function deleteUserAccount(
  uid: string,
): Promise<DeleteAccountRefusal | undefined> {
  const userRef = firestore.collection(USER_COLLECTION_ID).doc(uid);
  const userData = (await userRef.get()).data() as FirebaseUserInfo | undefined;
  // A guest link is shared by several people and managed on the firecall.
  if (isFirecallGuest(userData)) return 'guest';
  // Keeps the app from losing its last admin by accident.
  if (userData?.isAdmin) return 'admin';

  await Promise.all([
    ...OWNED_DOCUMENTS.map(([collection, field]) =>
      deleteOwnedDocuments(collection, field, uid),
    ),
    unlinkPersons(uid),
    firestore.collection(USER_SETTINGS_COLLECTION_ID).doc(uid).delete(),
  ]);
  await userRef.delete();
  await firebaseAuth.deleteUser(uid);
  userSessionCache.invalidate(uid);
  return undefined;
}
