import { NextResponse, type NextRequest } from 'next/server';

import { legacyRedirectUrl } from './lib/legacy-redirect';

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const moved = legacyRedirectUrl(
    request.headers.get('host'),
    pathname,
    search,
    process.env.CANONICAL_HOST,
  );
  return moved ? NextResponse.redirect(moved, 308) : NextResponse.next();
}

export const config = {
  // Pages only: skip Next internals and anything with a file extension.
  matcher: ['/((?!_next|.*\\..*).*)'],
};
