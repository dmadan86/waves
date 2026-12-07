import { buildRow, makeLimiter, optedOut } from '@/lib/pv';

export const runtime = 'nodejs';

const allow = makeLimiter();

/**
 * Cookieless page counter. Always answers 204 so the beacon never learns
 * anything. The IP is used for the in-memory rate limit only and is never stored.
 * Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on this Vercel project; without
 * them it quietly counts nothing.
 */
export async function POST(request: Request): Promise<Response> {
  const done = new Response(null, { status: 204 });
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || optedOut(request.headers)) return done;

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!allow(ip)) return new Response(null, { status: 429 });

  let body: unknown;
  try {
    body = JSON.parse(await request.text()); // sendBeacon posts text/plain
  } catch {
    return done;
  }
  const row = buildRow(body, {
    userAgent: request.headers.get('user-agent'),
    country: request.headers.get('x-vercel-ip-country'),
  });
  if (!row) return done;

  try {
    await fetch(`${url}/rest/v1/web_page_views`, {
      method: 'POST',
      headers: {
        apikey: key,
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
        prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // counting is best-effort
  }
  return done;
}
