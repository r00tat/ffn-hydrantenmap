import { getLocale } from 'next-intl/server';
import DocsMarkdown from '../../../components/docs/DocsMarkdown';
import { loadDocsContentForRequest } from '../../../components/docs/loadDocsContentForRequest';

export default async function GeschaeftsbuchDocsPage() {
  const locale = await getLocale();
  const markdown = await loadDocsContentForRequest('geschaeftsbuch', locale);
  return <DocsMarkdown markdown={markdown} />;
}
