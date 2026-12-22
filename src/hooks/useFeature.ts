'use client';

import { useEffect, useMemo, useState } from 'react';
import type { FeatureGroup, FeatureRequirement } from '../common/features';
import { isFeatureEnabled } from '../common/features';
import { isRouteEnabled, routeFeature } from '../common/featureRoutes';
import useFirebaseLogin from './useFirebaseLogin';
import { useFirecall } from './useFirecall';

/**
 * Module switches in the UI (docs/gruppen-funktionen.md). They only open or
 * close the UI; server actions check on their own. Members need no extra
 * request: the list is part of `myGroups`, which is also cached offline.
 */

/** One request per firecall and page load, shared by all components. */
const guestRequests = new Map<string, Promise<string[]>>();

function loadDisabledFeatures(firecallId: string): Promise<string[]> {
  let request = guestRequests.get(firecallId);
  if (!request) {
    // Loaded on demand: only guests and admins without membership need it, and
    // the module pulls in the Firebase Admin SDK outside of the Next.js build.
    request = import('../app/groups/featureActions')
      .then((actions) => actions.getFirecallDisabledFeatures(firecallId))
      .catch((err) => {
        console.warn('features of the firecall group not available', err);
        guestRequests.delete(firecallId);
        return [];
      });
    guestRequests.set(firecallId, request);
  }
  return request;
}

/** The group of the current firecall, `undefined` while unknown. */
export function useFirecallFeatureGroup(): FeatureGroup | undefined {
  const { id: firecallId, group: groupId } = useFirecall();
  const { isAuthorized, groups, myGroups } = useFirebaseLogin();
  const [loaded, setLoaded] = useState<{ firecallId: string; disabledFeatures: string[] }>();

  const own = groupId ? myGroups?.find((g) => g.id === groupId) : undefined;
  // `groups` comes with the session and is there before `myGroups`; without it
  // every member would send a request while their groups are loading.
  const isMember = !!groupId && (!!own || !!groups?.includes(groupId));
  const requestId =
    isAuthorized && groupId && !isMember && firecallId && firecallId !== 'unknown'
      ? firecallId
      : undefined;

  useEffect(() => {
    if (!requestId) return;
    let active = true;
    void loadDisabledFeatures(requestId).then((disabledFeatures) => {
      if (active) setLoaded({ firecallId: requestId, disabledFeatures });
    });
    return () => {
      active = false;
    };
  }, [requestId]);

  return useMemo(() => {
    if (own) return own;
    if (requestId && loaded?.firecallId === requestId) {
      return { id: groupId, disabledFeatures: loaded.disabledFeatures };
    }
    return undefined;
  }, [own, requestId, loaded, groupId]);
}

/** Does this group have the module? Unknown groups count as "yes". */
export function useGroupFeature(
  groupId: string | undefined,
  requirement: FeatureRequirement,
): boolean {
  const { myGroups } = useFirebaseLogin();
  return isFeatureEnabled(
    groupId ? myGroups?.find((g) => g.id === groupId) : undefined,
    requirement,
  );
}

/** Does the group of the current firecall have the module? */
export function useFirecallFeature(requirement: FeatureRequirement): boolean {
  return isFeatureEnabled(useFirecallFeatureGroup(), requirement);
}

/** Checks whether the page behind a path is available. */
export function useRouteEnabled(): (pathname: string) => boolean {
  const { myGroups } = useFirebaseLogin();
  const firecallGroup = useFirecallFeatureGroup();
  return useMemo(
    () => (pathname: string) =>
      isRouteEnabled(routeFeature(pathname), { firecallGroup, groups: myGroups ?? [] }),
    [firecallGroup, myGroups],
  );
}
