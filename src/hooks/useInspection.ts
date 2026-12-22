'use client';

import { doc, onSnapshot } from 'firebase/firestore';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AtemschutzGeraet } from '../common/atemschutz';
import {
  applyInspectionChange,
  INSPECTION_COLLECTION_ID,
  type Inspection,
  type InspectionChange,
  type InspectionType,
} from '../common/atemschutzInspection';
import { changeInspection } from '../components/Atemschutz/inspectionActions';
import { firestore } from '../components/firebase/firebase';
import { GROUP_COLLECTION_ID } from '../components/firebase/firestore';

interface PendingChange {
  key: number;
  change: InspectionChange;
  /** Set once saved; the change is dropped when a snapshot has reached it. */
  revision?: number;
}

let nextKey = 0;

/**
 * One inspection, live, with the own changes shown before the server confirms
 * them. The changes of others arrive through the snapshot, and the own pending
 * ones are applied on top of it.
 */
export default function useInspection(
  groupId: string,
  id: string,
  geraete: AtemschutzGeraet[],
  types: InspectionType[],
) {
  const [server, setServer] = useState<Inspection>();
  const [state, setState] = useState<'loading' | 'ready' | 'gone'>('loading');
  const [pending, setPending] = useState<PendingChange[]>([]);

  useEffect(
    () =>
      onSnapshot(
        doc(firestore, GROUP_COLLECTION_ID, groupId, INSPECTION_COLLECTION_ID, id),
        (snapshot) => {
          const data = snapshot.data() as Inspection | undefined;
          // An empty cache answers "missing" before the server has been asked.
          if (!data && snapshot.metadata.fromCache) return;
          setServer(data && !data.deleted ? { ...data, id: snapshot.id } : undefined);
          setState(data && !data.deleted ? 'ready' : 'gone');
          const revision = data?.revision ?? 0;
          setPending((prev) => {
            const rest = prev.filter((p) => p.revision === undefined || p.revision > revision);
            return rest.length === prev.length ? prev : rest;
          });
        },
        (err) => {
          console.error('useInspection failed', err);
          setState('gone');
        },
      ),
    [groupId, id],
  );

  const inspection = useMemo(() => {
    if (!server) return undefined;
    return pending.reduce((current, { change, revision }) => {
      if (revision !== undefined && revision <= (server.revision ?? 0)) return current;
      try {
        return applyInspectionChange(current, change, {
          groupId,
          id,
          type: types.find((entry) => entry.id === current.typeId),
          geraet:
            change.kind === 'addDevice'
              ? geraete.find((g) => g.id === change.geraetId)
              : undefined,
        });
      } catch {
        // Somebody removed the device meanwhile; the server reports it.
        return current;
      }
    }, server);
  }, [geraete, groupId, id, pending, server, types]);

  /** Saves one change; resolves to an error key when it was rejected. */
  const submit = useCallback(
    async (change: InspectionChange): Promise<string | undefined> => {
      nextKey += 1;
      const key = nextKey;
      setPending((prev) => [...prev, { key, change }]);
      let error: string | undefined;
      let revision: number | undefined;
      try {
        const result = await changeInspection(groupId, id, change);
        if (result.success) revision = result.revision;
        else error = result.error ?? 'saveFailed';
      } catch (err) {
        console.error('changeInspection failed', err);
        error = 'saveFailed';
      }
      setPending((prev) =>
        revision === undefined
          ? prev.filter((p) => p.key !== key)
          : prev.map((p) => (p.key === key ? { ...p, revision } : p)),
      );
      return error;
    },
    [groupId, id],
  );

  return { inspection, state, saving: pending.some((p) => p.revision === undefined), submit };
}
