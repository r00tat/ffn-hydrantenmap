'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';

/**
 * Downloads the firecall report as PDF. It is created on the server and the
 * same one as in the Drive archive, so there is only one PDF export
 * (docs/einsatz-archiv.md, "PDF-Export").
 */
export default function useFirecallReportDownload(firecall: { id?: string; name?: string }) {
  const t = useTranslations('print');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const { id, name } = firecall;

  const download = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/einsatz/${encodeURIComponent(id ?? '')}/bericht`);
      if (!res.ok) throw new Error(`report ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `${t('pdfFilenamePrefix')}_${name || t('pdfFilenameFallback')}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('firecall report download failed', err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [id, name, t]);

  return { loading, failed, download };
}
