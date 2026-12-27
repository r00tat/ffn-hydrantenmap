import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function SchadstoffDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('schadstoff', locale);
  return <DocsMarkdown markdown={markdown} />;
}
