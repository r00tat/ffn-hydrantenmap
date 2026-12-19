import 'server-only';

import { FIRECALL_COLLECTION_ID } from '../../components/firebase/firestore';
import { firestore } from '../firebase/admin';
import { getDefaultStorageBucket } from '../firebase/storageBucket';
import type { BackupSource, StoredFile } from './firecallBackup';

/**
 * Pfad einer Datei im Standard-Bucket aus dem, was am Einsatz gespeichert ist:
 * `gs://bucket/pfad`, eine Download-URL (`…/o/<pfad kodiert>?alt=media…`) oder
 * ein nackter Pfad. Gleiche Formen, die `ref(storage, url)` im Browser annimmt.
 */
export function storagePathFromUrl(url: string): string {
  if (url.startsWith('gs://')) {
    return url.replace(/^gs:\/\/[^/]+\//, '');
  }
  const match = url.match(/\/o\/([^?]+)/);
  if (url.startsWith('http') && match) {
    return decodeURIComponent(match[1]);
  }
  return url.replace(/^\/+/, '');
}

export function adminBackupSource(firecallId: string): BackupSource {
  const callDoc = firestore.collection(FIRECALL_COLLECTION_ID).doc(firecallId);
  const collectionAt = (path: string[]) =>
    firestore.collection([callDoc.path, ...path].join('/'));

  return {
    async readFirecall() {
      const snapshot = await callDoc.get();
      return snapshot.exists ? snapshot.data() : undefined;
    },
    async readCollection(path, orderBy) {
      const snapshot = await collectionAt(path).get();
      const docs = snapshot.docs.map((d) => ({ id: d.id, data: d.data() }));
      // Im Speicher sortiert, nicht per `orderBy`: Firestore ließe Dokumente
      // ohne das Feld stillschweigend weg — in einer Sicherung vor dem
      // Löschen wäre das ein Datenverlust.
      if (orderBy) {
        docs.sort(
          (a, b) => Number(a.data[orderBy] ?? 0) - Number(b.data[orderBy] ?? 0),
        );
      }
      return docs;
    },
    async countCollection(path) {
      const snapshot = await collectionAt(path).count().get();
      return snapshot.data().count;
    },
    async listSubcollections() {
      const collections = await callDoc.listCollections();
      return collections.map((c) => c.id);
    },
    async downloadFile(url): Promise<StoredFile | undefined> {
      const bucket = await getDefaultStorageBucket();
      const file = bucket.file(storagePathFromUrl(url));
      const [exists] = await file.exists();
      if (!exists) return undefined;
      const [[data], [metadata]] = await Promise.all([file.download(), file.getMetadata()]);
      return { data, contentType: metadata.contentType };
    },
  };
}
