import { isDynamicServerError } from 'next/dist/client/components/hooks-server-context';
import { NextResponse } from 'next/server';
import { ApiException } from '../errors';

/** The watch shows the text of a 409; for anything else it has its own text. */
export function wearErrorResponse(err: unknown): NextResponse {
  if (isDynamicServerError(err)) throw err;
  if (err instanceof ApiException) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error('request of the watch failed', err);
  return NextResponse.json({ error: 'request failed' }, { status: 500 });
}
