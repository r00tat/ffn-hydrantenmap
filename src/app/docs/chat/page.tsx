import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function ChatDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('chat', locale);
  return <DocsMarkdown markdown={markdown} />;
}
