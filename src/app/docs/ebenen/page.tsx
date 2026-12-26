import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function EbenenDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('ebenen', locale);
  return <DocsMarkdown markdown={markdown} />;
}
