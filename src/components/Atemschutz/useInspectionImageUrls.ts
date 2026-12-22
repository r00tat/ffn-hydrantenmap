'use client';

import { useEffect, useState } from 'react';
import { inspectionImageUrls } from './inspectionActions';

/**
 * Signed URLs of the photos. Asks again as soon as a path without a URL shows
 * up — while an inspection is open, others add photos at any time.
 */
export default function useInspectionImageUrls(
  groupId: string,
  inspectionId: string,
  paths: string[],
) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState(false);
  const missing = paths.filter((path) => !urls[path]).join('\n');

  useEffect(() => {
    if (!missing) return;
    let active = true;
    inspectionImageUrls(groupId, inspectionId)
      .then((result) => {
        if (!active) return;
        if (result.success && result.urls) {
          const loaded = result.urls;
          setUrls((prev) => ({ ...prev, ...loaded }));
        }
        setLoadError(!result.success);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [groupId, inspectionId, missing]);

  return { urls, loadError: loadError && !!missing };
}
