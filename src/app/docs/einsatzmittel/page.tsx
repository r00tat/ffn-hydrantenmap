import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function EinsatzmittelDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('einsatzmittel', locale);
  return <DocsMarkdown markdown={markdown} />;
}
