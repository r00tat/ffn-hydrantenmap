import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function DruckenDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('drucken', locale);
  return <DocsMarkdown markdown={markdown} />;
}
