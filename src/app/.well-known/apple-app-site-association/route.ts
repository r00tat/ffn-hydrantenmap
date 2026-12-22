import { appleAppSiteAssociation } from '../../../common/iosApp';

/**
 * Apple fetches this file without extension and expects JSON. 404 until the
 * team ID is known (docs/ios-app.md).
 */
export function GET(): Response {
  const association = appleAppSiteAssociation();
  if (!association) return new Response('Not found', { status: 404 });
  return Response.json(association);
}
