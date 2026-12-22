'use client';

import { useEffect, useState } from 'react';
import { inspectionImageUrls } from './inspectionActions';

/** Signed URLs of the photos; loads only when `inspectionId` is set. */
export default function useInspectionImageUrls(groupId: string, inspectionId?: string) {
  const [urls, setUrls] = useState<Record<string, string>>();
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!inspectionId) return;
    let active = true;
    inspectionImageUrls(groupId, inspectionId)
      .then((result) => {
        if (!active) return;
        if (result.success && result.urls) setUrls(result.urls);
        else setLoadError(true);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [groupId, inspectionId]);

  return { urls: urls ?? {}, loading: !!inspectionId && !urls && !loadError, loadError };
}
