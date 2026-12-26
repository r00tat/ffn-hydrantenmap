import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function OfflineDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('offline', locale);
  return <DocsMarkdown markdown={markdown} />;
}
