import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function AtemschutzDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('atemschutz', locale);
  return <DocsMarkdown markdown={markdown} />;
}
