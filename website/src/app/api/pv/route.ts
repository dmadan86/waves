import { buildRow, makeLimiter, optedOut } from '@/lib/pv';

export const runtime = 'nodejs';

const allow = makeLimiter();
// The same IP, event and path inside 5 seconds is a double fire, not a second view.
const first = makeLimiter(1, 5000);

/**
 * Cookieless page counter. Always answers 204 so the beacon never learns
 * anything. The IP is used for the in-memory rate limit and dedupe only and is
 * never stored. Writes through the insert-only `waves_record_page_view` function
 * with the public anon key (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY);
 * without them it quietly counts nothing.
 */
export async function POST(request: Request): Promise<Response> {
  const done = new Response(null, { status: 204 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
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
  if (!row || !first(`${ip}|${row.event}|${row.path}`)) return done;

  try {
    await fetch(`${url}/rest/v1/rpc/waves_record_page_view`, {
      method: 'POST',
      headers: {
        apikey: key,
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        p_event: row.event,
        p_path: row.path,
        p_referrer_host: row.referrer_host,
        p_utm_source: row.utm_source,
        p_utm_medium: row.utm_medium,
        p_utm_campaign: row.utm_campaign,
        p_country: row.country,
        p_device: row.device,
        p_locale: row.locale,
      }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // counting is best-effort
  }
  return done;
}
