import { useCallback, useEffect, useRef, useState } from 'react';
import type { HazmatMaterial } from '../common/hazmat';
import useDebounce from './useDebounce';
import useFirebaseLogin from './useFirebaseLogin';

export type HazmatSearchState = 'idle' | 'searching' | 'done' | 'failed';

/**
 * Search in the hazmat database. The records stay while the next search is
 * running; only `done` says that they belong to the current input.
 */
export default function useHazmatDb(
  unNumber = '',
  name = '',
): [HazmatMaterial[], HazmatSearchState] {
  const { user, isSignedIn } = useFirebaseLogin();
  const [records, setRecords] = useState<HazmatMaterial[]>([]);
  const [finished, setFinished] = useState<{ key: string; failed: boolean }>();
  const key = JSON.stringify([unNumber, name]);
  const latest = useRef(key);

  const search = useCallback(async () => {
    if (!isSignedIn || !user || !(unNumber || name)) return;
    try {
      const token = await user.getIdToken();
      const params = new URLSearchParams({ unnumber: unNumber, name });
      const response = await fetch(`/api/hazmat?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`hazmat search ${response.status}`);
      const found: HazmatMaterial[] = await response.json();
      // A slow answer to an earlier input must not replace the current one.
      if (latest.current !== key) return;
      setRecords(found);
      setFinished({ key, failed: false });
    } catch (err) {
      console.error('hazmat search failed', err);
      if (latest.current !== key) return;
      setRecords([]);
      setFinished({ key, failed: true });
    }
  }, [isSignedIn, key, name, unNumber, user]);

  const debouncedSearch = useDebounce(search);
  useEffect(() => {
    latest.current = key;
    debouncedSearch();
  }, [debouncedSearch, key]);

  const state: HazmatSearchState = !(unNumber || name)
    ? 'idle'
    : finished?.key !== key
      ? 'searching'
      : finished.failed
        ? 'failed'
        : 'done';
  return [records, state];
}
