import 'server-only';

import { headers } from 'next/headers';
import { isIosApp } from '../../common/iosAppFeatures';
import { loadDocsContent } from './loadDocsContent';
import { selectPlatformContent } from './platformContent';

/** The guide as the app or browser of this request should see it. */
export async function loadDocsContentForRequest(
  slug: string,
  locale: string,
): Promise<string> {
  const userAgent = (await headers()).get('user-agent') ?? '';
  return selectPlatformContent(
    await loadDocsContent(slug, locale),
    isIosApp(userAgent),
  );
}
