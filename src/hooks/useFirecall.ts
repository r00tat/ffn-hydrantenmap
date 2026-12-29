'use client';

import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import {
  createContext,
  Dispatch,
  SetStateAction,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { db, firestore } from '../components/firebase/firebase';
import {
  CrewAssignment,
  CrewFunktion,
  Firecall,
  FIRECALL_COLLECTION_ID,
} from '../components/firebase/firestore';
import { ATS_FUNKTION } from '../common/vehicle-utils';
import useFirebaseLogin from './useFirebaseLogin';
import { isOffline, subscribeConnectivity } from '../lib/connectivity';
import { subscribeRetryingAfterPendingWrites } from '../lib/snapshotRetry';

/**
 * How long a cached latest firecall waits for the server's answer. After that
 * it is shown anyway: on a very slow connection the previous firecall is
 * better than none.
 */
export const LAST_FIRECALL_SERVER_TIMEOUT_MS = 5_000;

export const defaultFirecall: Firecall = {
  id: 'unknown',
  name: '',
};

export interface FirecallContextType {
  firecall: Firecall | undefined;
  setFirecallId?: Dispatch<SetStateAction<string | undefined>>;
  crewAssignments: CrewAssignment[];
  assignVehicle: (id: string, vehicleId: string | null, vehicleName: string) => Promise<void>;
  updateFunktion: (id: string, funktion: CrewFunktion) => Promise<void>;
}

const noopAsync = async () => {};

export const FirecallContext = createContext<FirecallContextType>({
  firecall: defaultFirecall,
  crewAssignments: [],
  assignVehicle: noopAsync,
  updateFunktion: noopAsync,
});

export function useLastFirecall() {
  const [firecall, setFirecall] = useState<Firecall>(defaultFirecall);
  const {
    isAuthorized,
    hasFirebaseUser,
    groups,
    firecall: firecallClaim,
    offlineAuth,
  } = useFirebaseLogin();

  useEffect(() => {
    // `hasFirebaseUser` zusätzlich zu `isAuthorized`: letzteres ist beim ersten
    // Render optimistisch aus dem Session-Cache vorbelegt, `request.auth` aber
    // noch null — der Listener liefe in ein `permission-denied`.
    if (isAuthorized && hasFirebaseUser) {
      if (!firecallClaim) {
        const q = query(
          collection(db, FIRECALL_COLLECTION_ID),
          where('deleted', '==', false),
          where('group', 'in', groups),
          orderBy('date', 'desc'),
          limit(1),
        );
        // The cached answer may be the previous firecall. Shown right away, it
        // ends up in the first menu link tapped (`/einsatz/<id>/…`), and the
        // address then outranks the server's answer for good. So it is held
        // back until the server answers — unless there is none to wait for.
        let published = false;
        let timedOut = false;
        let held: Firecall | undefined;
        const publish = (fc: Firecall) => {
          published = true;
          setFirecall(fc);
        };
        const publishHeld = () => {
          if (!published && held) publish(held);
        };
        const noServer = () => timedOut || offlineAuth || isOffline();

        const timer = setTimeout(() => {
          timedOut = true;
          publishHeld();
        }, LAST_FIRECALL_SERVER_TIMEOUT_MS);
        const unsubConnectivity = subscribeConnectivity(() => {
          if (noServer()) publishHeld();
        });
        const unsub = onSnapshot(
          q,
          // Without this the server confirming an unchanged cache is silent.
          { includeMetadataChanges: true },
          (querySnapshot) => {
            if (querySnapshot.empty) {
              held = undefined;
              console.info(`no firecalls received`);
              return;
            }
            // Pure metadata changes must not re-render every consumer.
            if (published && querySnapshot.docChanges().length === 0) return;
            const firstDoc = querySnapshot.docs[0];
            const fc: Firecall = {
              id: firstDoc.id,
              group: 'ffnd',
              ...firstDoc.data(),
            } as Firecall;
            if (!published && querySnapshot.metadata.fromCache && !noServer()) {
              held = fc;
              return;
            }
            publish(fc);
          },
          (err) => {
            console.warn('could not watch the latest firecall', err);
            publishHeld();
          },
        );
        return () => {
          clearTimeout(timer);
          unsubConnectivity();
          unsub();
        };
      } else {
        // we can only query the one and only firecall

        const unsub = onSnapshot(doc(firestore, FIRECALL_COLLECTION_ID, firecallClaim), (doc) => {
          if (doc.exists()) {
            const fc: Firecall = {
              id: doc.id,
              ...doc.data(),
            } as Firecall;
            setFirecall(fc);
            console.log(`Current firecall ${fc.id} ${fc.name} ${fc.date}`, fc);
          } else {
            console.warn(`firecall from claim with id ${firecallClaim} not found!`);
          }
        });
        return () => {
          unsub();
        };
      }
    } else {
      return () => {};
    }
  }, [firecallClaim, groups, hasFirebaseUser, isAuthorized, offlineAuth]);

  return firecall;
}

export function useFirecallSwitcher(): Pick<FirecallContextType, 'firecall' | 'setFirecallId'> {
  const [firecallId, setFirecallId] = useState<string>();
  const [firecall, setFirecall] = useState<Firecall>();
  // Wie in `useLastFirecall`: die gewaehlte Einsatz-ID kommt aus URL oder
  // Speicher und steht oft schon, bevor der Firebase-Client seinen Benutzer
  // hat. `request.auth` ist dann null und die Regel lehnt ab.
  const { hasFirebaseUser } = useFirebaseLogin();

  useEffect(() => {
    if (!firecallId || !hasFirebaseUser) {
      const unsetFirecall = async () => {
        setFirecall(undefined);
      };
      unsetFirecall();
    } else {
      // Ein offline angelegter Einsatz fehlt nach dem Reconnect auf dem
      // Server, bis sein Schreibvorgang durch ist — die Leseregel lehnt bis
      // dahin ab. Deshalb nach den offenen Schreibvorgängen neu anmelden
      // (siehe `snapshotRetry.ts`).
      const unsubscribe = subscribeRetryingAfterPendingWrites(
        firestore,
        (handleError) =>
          onSnapshot(
            doc(firestore, FIRECALL_COLLECTION_ID, firecallId),
            (docSnapshot) => {
              if (docSnapshot.exists()) {
                const fc: Firecall = {
                  id: docSnapshot.id,
                  ...docSnapshot.data(),
                } as Firecall;
                setFirecall(fc);
                console.log(
                  `selected firecall ${fc.id} ${fc.name} ${fc.date}: ${JSON.stringify(fc)}`,
                );
              } else {
                console.warn(`firecall with id ${firecallId} not found!`);
              }
            },
            handleError,
          ),
        // Ohne diesen Zweig wirft `onSnapshot` die Ablehnung als unbehandelte
        // Promise-Ablehnung — sie landet dann im globalen Reporter statt hier.
        (err) => {
          console.warn(`could not watch firecall ${firecallId}`, err);
        },
      );
      return () => {
        unsubscribe();
      };
    }
  }, [firecallId, hasFirebaseUser]);

  return {
    firecall,
    setFirecallId,
  };
}

export function useLastOrSelectedFirecall(): Pick<
  FirecallContextType,
  'firecall' | 'setFirecallId'
> {
  const lastFirecall = useLastFirecall();
  const { firecall, setFirecallId } = useFirecallSwitcher();

  return { firecall: firecall || lastFirecall, setFirecallId };
}

export const useFirecallSelect = (): Dispatch<SetStateAction<string | undefined>> | undefined => {
  const { setFirecallId } = useContext(FirecallContext);
  return setFirecallId;
};

export const useFirecall = (): Firecall => {
  const { firecall } = useContext(FirecallContext);
  return firecall || defaultFirecall;
};

export const useFirecallId = (): string => {
  const { firecall } = useContext(FirecallContext);
  return firecall?.id || 'unknown';
};

export const useCrewForVehicle = (vehicleId: string): CrewAssignment[] => {
  const { crewAssignments } = useContext(FirecallContext);
  return useMemo(
    () =>
      crewAssignments
        .filter((c) => c.vehicleId === vehicleId)
        .sort((a, b) => {
          const lastA = a.name.split(' ').pop() || '';
          const lastB = b.name.split(' ').pop() || '';
          return lastA.localeCompare(lastB, 'de');
        }),
    [crewAssignments, vehicleId],
  );
};

export const useCrewCountForVehicle = (vehicleId: string | undefined): number => {
  const { crewAssignments } = useContext(FirecallContext);
  return useMemo(
    () => (vehicleId ? crewAssignments.filter((c) => c.vehicleId === vehicleId).length : 0),
    [crewAssignments, vehicleId],
  );
};

/** Anzahl der dem Fahrzeug zugeordneten Atemschutzträger */
export const useAtsCountForVehicle = (vehicleId: string | undefined): number => {
  const { crewAssignments } = useContext(FirecallContext);
  return useMemo(
    () =>
      vehicleId
        ? crewAssignments.filter((c) => c.vehicleId === vehicleId && c.funktion === ATS_FUNKTION)
            .length
        : 0,
    [crewAssignments, vehicleId],
  );
};

export const useCrewAssignmentActions = () => {
  const { assignVehicle, updateFunktion } = useContext(FirecallContext);
  return { assignVehicle, updateFunktion };
};

export default useFirecall;
