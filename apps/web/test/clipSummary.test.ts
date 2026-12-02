/**
 * `/api/clip/summary` is what the iOS App Clip shows: who the caller owes and how
 * to pay them. The clip does no money maths, so a wrong sign, a UPI link for a
 * dollar debt, or somebody else's transfers here is what a person pays on.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
type Tables = Record<string, (cols: string) => Row[] | Row | null>;

const state: { tables: Tables; user: string | null } = { tables: {}, user: 'profile-me' };

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getUser: async () =>
        state.user
          ? { data: { user: { id: state.user } }, error: null }
          : { data: { user: null }, error: { message: 'bad jwt' } },
    },
    from(table: string) {
      let cols = '';
      let eqs: [string, unknown][] = [];
      const answer = () => {
        const raw = state.tables[table]?.(cols) ?? [];
        const rows = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter((r) =>
          eqs.every(([k, v]) => !(k in r) || r[k] === v),
        );
        return rows;
      };
      const q: Record<string, unknown> = {
        select: (c: string) => ((cols = c), q),
        eq: (k: string, v: unknown) => (eqs.push([k, v]), q),
        is: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({ data: answer()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) =>
          Promise.resolve({ data: answer(), error: null }).then(res),
      };
      return q;
    },
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://x.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
const { POST } = await import('../src/app/api/clip/summary/route');

const GROUP = '7473b904-c06b-490b-97b5-12e4b166db8b';
const ME = '11111111-1111-4111-8111-111111111111';
const ASHA = '22222222-2222-4222-8222-222222222222';
const RAJ = '33333333-3333-4333-8333-333333333333';

const members = (extra: Row = {}): Row[] => [
  {
    id: ME,
    group_id: GROUP,
    profile_id: 'profile-me',
    ghost_name: null,
    role: 'member',
    profile: { display_name: 'Me' },
  },
  {
    id: ASHA,
    group_id: GROUP,
    profile_id: 'profile-asha',
    ghost_name: null,
    role: 'admin',
    profile: { display_name: 'Asha' },
    ...extra,
  },
  { id: RAJ, group_id: GROUP, profile_id: null, ghost_name: 'Raj', role: 'member', profile: null },
];

function setup(opts: {
  simplify?: boolean;
  asha?: Row;
  net?: Row[];
  pairs?: Row[];
  settlements?: Row[];
}) {
  state.user = 'profile-me';
  const net = opts.net ?? [
    { group_id: GROUP, member_id: ME, currency: 'INR', balance: '-50000' },
    { group_id: GROUP, member_id: ASHA, currency: 'INR', balance: '50000' },
  ];
  state.tables = {
    groups: (cols) => ({
      id: GROUP,
      name: 'Goa trip',
      cover_emoji: '🏖️',
      simplify_debts: opts.simplify ?? true,
      units: null,
      ...(cols === '' ? {} : {}),
    }),
    group_members: () => members(opts.asha),
    group_balances: () => net,
    pairwise_balances: () => opts.pairs ?? [],
    settlements: () => opts.settlements ?? [],
  };
}

const call = (body: unknown, auth: string | null = 'Bearer jwt') =>
  POST(
    new Request('https://app.wavs.co.in/api/clip/summary', {
      method: 'POST',
      headers: auth ? { authorization: auth } : {},
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => setup({}));

describe('/api/clip/summary', () => {
  it('refuses a call with no token, a bad token or a bad body', async () => {
    expect((await call({ groupId: GROUP }, null)).status).toBe(401);
    state.user = null;
    expect((await call({ groupId: GROUP })).status).toBe(401);
    setup({});
    expect((await call({ groupId: 'nope' })).status).toBe(400);
  });

  it('gives a non-member nothing', async () => {
    state.tables.group_members = () => members().filter((m) => m.id !== ME);
    const res = await call({ groupId: GROUP });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'NOT_FOUND' });
  });

  it('shows the member what they owe, with the server-formatted amount and a UPI link for INR', async () => {
    setup({ asha: { payment_rail: 'upi', payment_handle: 'asha@bank' } });
    const body = await (await call({ groupId: GROUP, locale: 'en_IN' })).json();
    expect(body.group).toEqual({ id: GROUP, name: 'Goa trip', coverEmoji: '🏖️' });
    expect(body.me.memberId).toBe(ME);
    expect(body.net).toEqual([{ currency: 'INR', balance: '-50000' }]);
    expect(body.pay).toHaveLength(1);
    expect(body.pay[0]).toMatchObject({
      toMemberId: ASHA,
      toName: 'Asha',
      amount: '50000',
      currency: 'INR',
      display: '₹500',
      rail: 'upi',
      method: 'upi',
      handle: 'asha@bank',
    });
    expect(body.pay[0].link.uri).toMatch(/^upi:\/\/pay\?pa=asha%40bank/);
    expect(body.receive).toEqual([]);
  });

  it('offers no UPI link for a debt that is not in rupees, and no link at all without a handle', async () => {
    setup({
      asha: { payment_rail: 'upi', payment_handle: 'asha@bank' },
      net: [
        { group_id: GROUP, member_id: ME, currency: 'USD', balance: '-2500' },
        { group_id: GROUP, member_id: ASHA, currency: 'USD', balance: '2500' },
      ],
    });
    let body = await (await call({ groupId: GROUP })).json();
    expect(body.pay[0]).toMatchObject({ currency: 'USD', display: '$25', link: null });

    setup({});
    body = await (await call({ groupId: GROUP })).json();
    expect(body.pay[0]).toMatchObject({ handle: null, link: null, rail: 'other', method: 'other' });
  });

  it('links PayPal in any currency', async () => {
    setup({
      asha: { payment_rail: 'paypal', payment_handle: 'asha' },
      net: [
        { group_id: GROUP, member_id: ME, currency: 'GBP', balance: '-1000' },
        { group_id: GROUP, member_id: ASHA, currency: 'GBP', balance: '1000' },
      ],
    });
    const body = await (await call({ groupId: GROUP })).json();
    expect(body.pay[0].link).toEqual({ kind: 'web', uri: 'https://paypal.me/asha/10.00GBP' });
    expect(body.pay[0].method).toBe('other');
  });

  it('keeps each currency apart when a group holds two', async () => {
    setup({
      net: [
        { group_id: GROUP, member_id: ME, currency: 'INR', balance: '-50000' },
        { group_id: GROUP, member_id: ASHA, currency: 'INR', balance: '50000' },
        { group_id: GROUP, member_id: ME, currency: 'USD', balance: '300' },
        { group_id: GROUP, member_id: RAJ, currency: 'USD', balance: '-300' },
      ],
    });
    const body = await (await call({ groupId: GROUP })).json();
    expect(body.net.map((n: Row) => n.currency).sort()).toEqual(['INR', 'USD']);
    expect(body.pay.map((p: Row) => p.currency)).toEqual(['INR']);
    expect(body.receive).toEqual([{ fromName: 'Raj', display: '$3' }]);
  });

  it('with simplify off, lists each real debt, and only the caller’s own', async () => {
    setup({
      simplify: false,
      pairs: [
        {
          group_id: GROUP,
          from_member_id: ME,
          to_member_id: ASHA,
          currency: 'INR',
          amount: '10000',
        },
        {
          group_id: GROUP,
          from_member_id: RAJ,
          to_member_id: ASHA,
          currency: 'INR',
          amount: '9000',
        },
      ],
    });
    const body = await (await call({ groupId: GROUP })).json();
    expect(body.pay.map((p: Row) => [p.toName, p.amount])).toEqual([['Asha', '10000']]);
  });

  it('says all settled with nothing to pay, and counts payments waiting for the payee', async () => {
    setup({
      net: [],
      settlements: [
        {
          id: 's1',
          group_id: GROUP,
          from_member_id: ME,
          to_member_id: ASHA,
          amount: '100',
          currency: 'INR',
          method: 'cash',
          rail: 'cash',
          status: 'initiated',
          initiated_at: '2026-12-01T00:00:00Z',
        },
      ],
    });
    const body = await (await call({ groupId: GROUP })).json();
    expect(body.net).toEqual([]);
    expect(body.pay).toEqual([]);
    expect(body.pendingMine).toBe(1);
  });
});

describe('invite pages', () => {
  it('offer the App Clip card on iPhone Safari', async () => {
    const { metadata } = await import('../src/app/join/layout');
    expect(metadata.other?.['apple-itunes-app']).toBe(
      'app-id=6813446645, app-clip-bundle-id=app.wavs.mobile.clip, app-clip-display=card',
    );
  });
});
