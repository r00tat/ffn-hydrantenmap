import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function WetterDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('wetter', locale);
  return <DocsMarkdown markdown={markdown} />;
}
