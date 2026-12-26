import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function KiDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('ki', locale);
  return <DocsMarkdown markdown={markdown} />;
}
