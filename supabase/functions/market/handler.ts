/**
 * market: a company buys materials through cnote, a separate marketplace with its own accounts.
 *
 * The owner connects a cnote API key once. It is stored encrypted and never leaves the server;
 * every other call goes through here, so an app never talks to cnote or holds the key. Off unless
 * MARKET_API_URL and MARKET_KEY (base64, 32 bytes) are both set.
 *
 * This only carries requests and quotes. No money moves: an accepted quote is an order the two
 * sides settle themselves, and the app saves it as an ordinary vendor order.
 */

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import type {
  MarketAward,
  MarketQuote,
  MarketRequest,
  MarketRequestSummary,
} from '../_shared/core.js';

import { errorResponse, HttpError, json, readBoundedJson } from '../_shared/auth.ts';
import { openSecret, sealSecret } from '../_shared/twoStep.ts';

export interface MarketDeps {
  asCaller: (request: Request) => SupabaseClient;
  asService: () => SupabaseClient;
  env: (name: string) => string | undefined;
  fetchImpl: typeof fetch;
  rateLimit: (service: SupabaseClient, request: Request, profileId: string) => Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^ck_(live|test)_[A-Za-z0-9_-]{43}$/;
/** What the key must be allowed to do; `:write` includes the matching `:read`. */
const SCOPES = ['profile:read', 'enquiries:write', 'messages:read'];
const TIMEOUT_MS = 12_000;

const ACTIONS = ['status', 'connect', 'disconnect', 'list', 'get', 'request', 'accept'] as const;
type Action = (typeof ACTIONS)[number];
const WRITES: ReadonlySet<Action> = new Set(['connect', 'disconnect', 'request', 'accept']);

const bad = (message: string) => new HttpError(400, 'VALIDATION_FAILED', message);
const uuid = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || !UUID.test(value)) throw bad(`${field} is not valid`);
  return value;
};
const text = (value: unknown, field: string, min: number, max: number): string => {
  const v = typeof value === 'string' ? value.trim() : '';
  if (v.length < min || v.length > max) throw bad(`${field} is not valid`);
  return v;
};

export async function handleMarket(request: Request, deps: MarketDeps): Promise<Response> {
  try {
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Use POST');
    const body = ((await readBoundedJson(request, 64_000)) ?? {}) as Record<string, unknown>;
    const action = ACTIONS.find((a) => a === body.action);
    if (!action) throw bad('action is not valid');
    const groupId = uuid(body.groupId, 'groupId');

    const caller = deps.asCaller(request);
    const { data: auth, error: authError } = await caller.auth.getUser();
    if (authError || !auth?.user) throw new HttpError(401, 'NOT_AUTHENTICATED', 'Sign in first');
    const service = deps.asService();
    await deps.rateLimit(service, request, auth.user.id as string);

    const base = deps.env('MARKET_API_URL')?.replace(/\/+$/, '');
    if (!base || !deps.env('MARKET_KEY'))
      throw new HttpError(404, 'MARKET_OFF', 'Buying materials is not available yet');

    // Runs as the caller: owner of this live company, two-step done, and not suspended for a write.
    const owner = await caller.rpc('waves_company_market_owner', {
      p_group_id: groupId,
      p_write: WRITES.has(action),
    });
    if (owner.error || !owner.data) {
      const blocked = owner.error?.message?.includes('COMPANY_BLOCKED');
      throw blocked
        ? new HttpError(403, 'COMPANY_BLOCKED', 'This business is suspended')
        : new HttpError(403, 'NOT_ALLOWED', 'Only the owner can buy materials here');
    }

    const seal = () => deps.env('MARKET_KEY');
    const api = (key: string) => client(deps.fetchImpl, base, key);

    if (action === 'connect') {
      const key = typeof body.key === 'string' ? body.key.trim() : '';
      if (!KEY.test(key)) throw new HttpError(400, 'KEY_INVALID', 'That is not a cnote key');
      const me = (await api(key)('GET', '/me')) as {
        scopes?: string[];
        business?: { name?: string } | null;
      };
      const has = new Set(me.scopes ?? []);
      const missing = SCOPES.filter((s) => !has.has(s) && !has.has(s.replace(/:read$/, ':write')));
      if (missing.length > 0 || !me.business)
        throw new HttpError(
          400,
          'KEY_LIMITED',
          'The key needs a business and permission to post requirements and read messages',
        );
      const buyerName = String(me.business.name ?? '').slice(0, 120);
      const { error } = await service.from('company_market_links').upsert({
        group_id: groupId,
        key_enc: await sealSecret(seal, new TextEncoder().encode(key)),
        buyer_name: buyerName,
        linked_by: owner.data,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new HttpError(500, 'INTERNAL', error.message);
      return json({ connected: true, buyerName });
    }

    if (action === 'disconnect') {
      const { error } = await service.from('company_market_links').delete().eq('group_id', groupId);
      if (error) throw new HttpError(500, 'INTERNAL', error.message);
      return json({ connected: false, buyerName: null });
    }

    const { data: link, error } = await service
      .from('company_market_links')
      .select('key_enc, buyer_name')
      .eq('group_id', groupId)
      .maybeSingle();
    if (error) throw new HttpError(500, 'INTERNAL', error.message);
    if (action === 'status')
      return json({ connected: !!link, buyerName: (link?.buyer_name as string) ?? null });
    if (!link) throw new HttpError(409, 'NOT_CONNECTED', 'Connect a cnote account first');
    const opened = await openSecret(seal, link.key_enc as string);
    // The server key changed since: only connecting again helps.
    if (!opened) throw new HttpError(409, 'NOT_CONNECTED', 'Connect your cnote account again');
    const call = api(new TextDecoder().decode(opened));

    if (action === 'list') {
      const page = (await call('GET', '/enquiries?limit=50')) as { items: Enquiry[] };
      return json({ requests: page.items.map(summary) });
    }
    if (action === 'request') {
      const created = (await call('POST', '/enquiries', requestBody(body))) as Enquiry;
      return json({ request: await full(call, created) });
    }

    const id = uuid(body.requestId, 'requestId');
    if (action === 'accept') {
      const quoteId = uuid(body.quoteId, 'quoteId');
      const before = await full(call, (await call('GET', `/enquiries/${id}`)) as Enquiry);
      // Accepted already: a retry after a dropped reply gets the same answer, not an error.
      if (!before.awards.some((a) => a.quoteId === quoteId)) {
        const quote = before.quotes.find((q) => q.id === quoteId);
        if (!quote) throw new HttpError(409, 'QUOTE_CHANGED', 'This quote is no longer open');
        const lines = quote.lines.filter((l) => !l.cannotSupply && l.unitPrice != null);
        await call('POST', `/enquiries/${id}/awards`, {
          awards: lines.map((l) => ({ enquiryLineId: l.lineId, quoteId })),
        });
      }
    }
    return json({
      request: await full(call, (await call('GET', `/enquiries/${id}`)) as Enquiry),
    });
  } catch (error) {
    return errorResponse(error, { fn: 'market' });
  }
}

// ─────────────────────────────────────────────────────────── cnote ──

type Call = (method: 'GET' | 'POST', path: string, body?: unknown) => Promise<unknown>;

/** One cnote call. Its messages are not passed on: they are written for cnote's own screens. */
function client(fetchImpl: typeof fetch, base: string, key: string): Call {
  return async (method, path, body) => {
    let response: Response;
    try {
      response = await fetchImpl(`${base}/v1${path}`, {
        method,
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new HttpError(502, 'MARKET_DOWN', 'cnote did not answer. Try again');
    }
    if (response.ok) return response.json();
    const code = ((await response.json().catch(() => null)) as { error?: { code?: string } } | null)
      ?.error?.code;
    console.warn(`cnote ${method} ${path.split('?')[0]}: ${response.status} ${code ?? ''}`);
    if (response.status === 401)
      throw new HttpError(409, 'KEY_REFUSED', 'cnote no longer accepts this key');
    if (response.status === 403)
      throw new HttpError(409, 'KEY_LIMITED', 'The cnote key is not allowed to do this');
    if (response.status === 404) throw new HttpError(404, 'NOT_FOUND', 'Not found in cnote');
    if (response.status === 409)
      throw new HttpError(409, 'QUOTE_CHANGED', 'This request or quote has changed');
    if (response.status === 422) throw new HttpError(400, 'MARKET_REFUSED', 'cnote refused this');
    if (response.status === 429)
      throw new HttpError(429, 'RATE_LIMITED', 'Too many requests. Try again in a minute');
    throw new HttpError(502, 'MARKET_DOWN', 'cnote did not answer. Try again');
  };
}

interface Match {
  sellerBusinessId: string;
  sellerName: string;
  conversationId: string | null;
  seller?: { verificationTier?: number; city?: string | null };
}
interface Enquiry {
  id: string;
  title: string;
  status: string;
  createdAt: string;
  deliveryCity: string | null;
  quantity: number | null;
  quantityUnit: string | null;
  lines?: { id: string; itemName: string; quantity: number; unit: string }[];
  matches?: Match[];
}
interface Quote {
  id: string;
  pricePaise: number;
  quantity: number;
  notes: string | null;
  validUntil: string | null;
  createdAt: string;
  leadTimeDays: number | null;
  gstIncluded?: boolean | null;
  lineTotals: { gstPaise: number; totalPaise: number } | null;
  lines?: {
    enquiryLineId: string;
    unitPricePaise: number | null;
    gstRatePct: number | null;
    cantSupply: boolean;
    leadTimeDays: number | null;
  }[];
}

const summary = (e: Enquiry): MarketRequestSummary => ({
  id: e.id,
  title: e.title,
  status: e.status,
  createdAt: e.createdAt,
  sellers: e.matches?.length ?? 0,
});

/** A request with each seller's latest quote and what was accepted. */
async function full(call: Call, e: Enquiry): Promise<MarketRequest> {
  const talks = (e.matches ?? []).filter((m) => m.conversationId);
  const [awarded, ...conversations] = await Promise.all([
    call('GET', `/enquiries/${e.id}/awards`) as Promise<{
      items: { orderId: string; quoteId: string; sellerBusinessId: string }[];
    }>,
    ...talks.map(
      (m) => call('GET', `/conversations/${m.conversationId}`) as Promise<{ quotes: Quote[] }>,
    ),
  ]);
  const awards = new Map<string, MarketAward>();
  for (const a of awarded.items)
    awards.set(a.orderId, {
      orderId: a.orderId,
      quoteId: a.quoteId,
      sellerId: a.sellerBusinessId,
    });
  const accepted = new Set([...awards.values()].map((a) => a.quoteId));
  const quotes = talks.flatMap((m, i) => {
    const sent = [...conversations[i]!.quotes].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
    // The latest quote replaces the ones before it, except one already accepted.
    const q = sent.find((x) => accepted.has(x.id)) ?? sent.at(-1);
    return q ? [shape(m, q)] : [];
  });
  return {
    ...summary(e),
    city: e.deliveryCity,
    lines: (e.lines ?? []).map((l) => ({
      id: l.id,
      name: l.itemName,
      quantity: l.quantity,
      unit: l.unit,
    })),
    quotes,
    awards: [...awards.values()],
  };
}

/** Per-line quotes only: requests made here always have lines, and only those can be accepted by line. */
function shape(m: Match, q: Quote): MarketQuote {
  const lines = q.lines ?? [];
  const waits = lines.flatMap((l) => (l.leadTimeDays == null ? [] : [l.leadTimeDays]));
  return {
    id: q.id,
    sellerId: m.sellerBusinessId,
    sellerName: m.sellerName,
    sellerCity: m.seller?.city ?? null,
    verified: (m.seller?.verificationTier ?? 0) > 0,
    lines: lines.map((l) => ({
      lineId: l.enquiryLineId,
      unitPrice: l.unitPricePaise,
      gstPct: l.gstRatePct,
      cannotSupply: l.cantSupply,
    })),
    total: q.lineTotals?.totalPaise ?? 0,
    gst: q.lineTotals?.gstPaise ?? 0,
    gstIncluded: q.gstIncluded === true,
    validUntil: q.validUntil,
    leadTimeDays: q.leadTimeDays ?? (waits.length > 0 ? Math.max(...waits) : null),
    notes: q.notes,
  };
}

/** The app's request form as a cnote requirement. Whole quantities only, as cnote takes them. */
function requestBody(body: Record<string, unknown>): unknown {
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (lines.length < 1 || lines.length > 20) throw bad('lines is not valid');
  const pincode = typeof body.pincode === 'string' ? body.pincode.trim() : '';
  if (pincode && !/^[1-9]\d{5}$/.test(pincode)) throw bad('pincode is not valid');
  const neededBy = typeof body.neededBy === 'string' ? body.neededBy.trim() : '';
  if (neededBy && !/^\d{4}-\d{2}-\d{2}$/.test(neededBy)) throw bad('neededBy is not valid');
  return {
    lines: lines.map((raw) => {
      const l = (raw ?? {}) as Record<string, unknown>;
      const quantity = Number(l.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9_999_999)
        throw bad('quantity is not valid');
      return {
        itemName: text(l.name, 'name', 2, 120),
        quantity,
        unit: text(l.unit, 'unit', 1, 20),
        categorySlug: 'building-construction',
      };
    }),
    deliveryCity: text(body.city, 'city', 2, 80),
    deliveryPincode: pincode || null,
    neededBy: neededBy || null,
  };
}
