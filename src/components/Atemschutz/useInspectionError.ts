'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';

/** Text for an error key of the inspection actions; unknown keys pass through. */
export default function useInspectionError(): (key?: string) => string {
  const t = useTranslations('atemschutz.pruefung.errors');
  return useCallback(
    (key?: string) => {
      const known = (key || 'saveFailed') as 'saveFailed';
      return t.has(known) ? t(known) : known;
    },
    [t],
  );
}
