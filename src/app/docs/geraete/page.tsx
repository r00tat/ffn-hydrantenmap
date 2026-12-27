import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function GeraeteDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('geraete', locale);
  return <DocsMarkdown markdown={markdown} />;
}
