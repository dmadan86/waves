import { describe, expect, it, vi } from 'vitest';

import { handleMarket, type MarketDeps } from './handler.ts';

const GROUP = '11111111-1111-4111-8111-111111111111';
const REQ = '22222222-2222-4222-8222-222222222222';
const QUOTE = '33333333-3333-4333-8333-333333333333';
const LINE = '44444444-4444-4444-8444-444444444444';
const KEY = `ck_live_${'a1-_'.repeat(10)}xyz`;
const MARKET_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));

interface World {
  link: Record<string, unknown> | null;
  owner: { data: string | null; error: { message: string } | null };
  awards: unknown[];
  posts: { path: string; body: unknown }[];
  auth: string[];
  status: Record<string, number>;
  rpc: ReturnType<typeof vi.fn>;
}
const world = (over: Partial<World> = {}): World => ({
  link: null,
  owner: { data: 'member-1', error: null },
  awards: [],
  posts: [],
  auth: [],
  status: {},
  rpc: vi.fn(),
  ...over,
});

const enquiry = {
  id: REQ,
  title: 'Cement',
  status: 'matched',
  createdAt: '2027-01-01T00:00:00Z',
  deliveryCity: 'Chennai',
  quantity: 10,
  quantityUnit: 'bags',
  lines: [{ id: LINE, itemName: 'Cement', quantity: 10, unit: 'bags' }],
  matches: [
    {
      sellerBusinessId: 's1',
      sellerName: 'Howrah',
      conversationId: 'c1',
      seller: { verificationTier: 2, city: 'Kolkata' },
    },
    { sellerBusinessId: 's2', sellerName: 'Quiet', conversationId: null },
  ],
};
const quote = (id: string, createdAt: string, unitPricePaise: number) => ({
  id,
  pricePaise: unitPricePaise,
  quantity: 10,
  notes: null,
  validUntil: null,
  createdAt,
  leadTimeDays: null,
  gstIncluded: false,
  lineTotals: { gstPaise: 100, totalPaise: unitPricePaise * 10 + 100 },
  lines: [
    { enquiryLineId: LINE, unitPricePaise, gstRatePct: 18, cantSupply: false, leadTimeDays: 3 },
  ],
});

function deps(w: World, env: Record<string, string> = {}): MarketDeps {
  const vars: Record<string, string | undefined> = {
    MARKET_API_URL: 'https://cnote.test/',
    MARKET_KEY,
    ...env,
  };
  const table = {
    upsert: async (row: Record<string, unknown>) => ((w.link = row), { error: null }),
    delete: () => ({ eq: async () => ((w.link = null), { error: null }) }),
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: w.link, error: null }) }) }),
  };
  const fetchImpl = async (url: string, init: RequestInit) => {
    const path = url.replace('https://cnote.test/v1', '');
    w.auth.push((init.headers as Record<string, string>).authorization!);
    const reply = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status: w.status[path] ?? status });
    if (init.method === 'POST') {
      w.posts.push({ path, body: JSON.parse(String(init.body)) });
      if (path.endsWith('/awards'))
        w.awards = [{ orderId: 'o1', quoteId: QUOTE, sellerBusinessId: 's1' }];
      return reply(path === '/enquiries' ? enquiry : { results: [] }, 201);
    }
    if (path === '/me')
      return reply({
        scopes: ['profile:read', 'enquiries:write', 'messages:write'],
        business: { name: 'Ganesh Constructions' },
      });
    if (path.startsWith('/enquiries?')) return reply({ items: [enquiry] });
    if (path.endsWith('/awards')) return reply({ items: w.awards });
    if (path.startsWith('/conversations/'))
      return reply({ quotes: [quote(QUOTE, '2027-01-03', 400), quote('old', '2027-01-02', 900)] });
    return reply(enquiry);
  };
  return {
    asCaller: () =>
      ({
        auth: { getUser: async () => ({ data: { user: { id: 'p1' } }, error: null }) },
        rpc: async (name: string, args: unknown) => (w.rpc(name, args), w.owner),
      }) as never,
    asService: () => ({ from: () => table }) as never,
    env: (name) => vars[name],
    fetchImpl: fetchImpl as never,
    rateLimit: async () => undefined,
  };
}
const send = async (w: World, body: Record<string, unknown>, env?: Record<string, string>) => {
  const res = await handleMarket(
    new Request('http://x', { method: 'POST', body: JSON.stringify({ groupId: GROUP, ...body }) }),
    deps(w, env),
  );
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};
const connected = async (over: Partial<World> = {}) => {
  const w = world(over);
  await send(w, { action: 'connect', key: KEY });
  w.auth.length = 0;
  return w;
};

describe('market', () => {
  it('is off until both server settings are there', async () => {
    for (const env of [{ MARKET_API_URL: '' }, { MARKET_KEY: '' }])
      expect((await send(world(), { action: 'status' }, env)).body.code).toBe('MARKET_OFF');
  });

  it('lets only the owner in, and asks for write access only for writes', async () => {
    const w = world({ owner: { data: null, error: { message: 'NOT_ALLOWED' } } });
    expect((await send(w, { action: 'status' })).status).toBe(403);
    expect(w.rpc).toHaveBeenLastCalledWith('waves_company_market_owner', {
      p_group_id: GROUP,
      p_write: false,
    });
    w.owner = { data: null, error: { message: 'COMPANY_BLOCKED' } };
    expect((await send(w, { action: 'request' })).body.code).toBe('COMPANY_BLOCKED');
    expect(w.rpc).toHaveBeenLastCalledWith('waves_company_market_owner', {
      p_group_id: GROUP,
      p_write: true,
    });
    expect(w.auth).toEqual([]);
  });

  it('stores the key encrypted and never returns it', async () => {
    const w = world();
    const res = await send(w, { action: 'connect', key: ` ${KEY} ` });
    expect(res.body).toEqual({ connected: true, buyerName: 'Ganesh Constructions' });
    expect(JSON.stringify(w.link)).not.toContain(KEY);
    const status = await send(w, { action: 'status' });
    expect(status.body).toEqual({ connected: true, buyerName: 'Ganesh Constructions' });
    await send(w, { action: 'list' });
    expect(w.auth.at(-1)).toBe(`Bearer ${KEY}`);
  });

  it('refuses a malformed or refused key without storing it', async () => {
    const w = world({ status: { '/me': 401 } });
    expect((await send(w, { action: 'connect', key: 'nope' })).body.code).toBe('KEY_INVALID');
    expect((await send(w, { action: 'connect', key: KEY })).body.code).toBe('KEY_REFUSED');
    expect(w.link).toBeNull();
  });

  it('needs a connection first, and again when the server key changed', async () => {
    expect((await send(world(), { action: 'list' })).body.code).toBe('NOT_CONNECTED');
    const w = await connected();
    const other = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
    expect((await send(w, { action: 'list' }, { MARKET_KEY: other })).body.code).toBe(
      'NOT_CONNECTED',
    );
  });

  it("shows each seller's latest quote only", async () => {
    const w = await connected();
    const { body } = await send(w, { action: 'get', requestId: REQ });
    expect(body.request).toMatchObject({ sellers: 2, city: 'Chennai', awards: [] });
    expect(body.request.quotes).toHaveLength(1);
    expect(body.request.quotes[0]).toMatchObject({
      id: QUOTE,
      sellerName: 'Howrah',
      verified: true,
      total: 4100,
      leadTimeDays: 3,
      lines: [{ lineId: LINE, unitPrice: 400, gstPct: 18, cannotSupply: false }],
    });
  });

  it('checks the request before sending it', async () => {
    const w = await connected();
    const line = { name: 'Cement', quantity: 10, unit: 'bags' };
    for (const patch of [
      { lines: [] },
      { lines: [{ ...line, quantity: 1.5 }] },
      { lines: [{ ...line, name: '' }] },
      { pincode: '012345' },
      { city: '' },
      { neededBy: 'soon' },
    ])
      expect(
        (await send(w, { action: 'request', city: 'Chennai', lines: [line], ...patch })).status,
      ).toBe(400);
    expect(w.posts).toEqual([]);
    const ok = await send(w, { action: 'request', city: 'Chennai', lines: [line] });
    expect(ok.status).toBe(200);
    expect(w.posts[0]).toMatchObject({
      path: '/enquiries',
      body: { deliveryCity: 'Chennai', lines: [{ itemName: 'Cement', quantity: 10 }] },
    });
  });

  it('accepts a quote once, however often it is asked', async () => {
    const w = await connected();
    const ask = { action: 'accept', requestId: REQ, quoteId: QUOTE };
    const first = await send(w, ask);
    expect(first.body.request.awards).toEqual([{ orderId: 'o1', quoteId: QUOTE, sellerId: 's1' }]);
    expect(w.posts).toEqual([
      {
        path: `/enquiries/${REQ}/awards`,
        body: { awards: [{ enquiryLineId: LINE, quoteId: QUOTE }] },
      },
    ]);
    expect((await send(w, ask)).body.request.awards).toHaveLength(1);
    expect(w.posts).toHaveLength(1);
  });

  it('does not accept a quote that was replaced', async () => {
    const w = await connected();
    const res = await send(w, {
      action: 'accept',
      requestId: REQ,
      quoteId: '55555555-5555-4555-8555-555555555555',
    });
    expect(res.body.code).toBe('QUOTE_CHANGED');
    expect(w.posts).toEqual([]);
  });

  it('forgets the key', async () => {
    const w = await connected();
    expect((await send(w, { action: 'disconnect' })).body.connected).toBe(false);
    expect(w.link).toBeNull();
  });
});
