/**
 * invite-accept: joining a shared group needs an account (ADR-006 amendment,
 * 2026-10-11). The handler is driven over injected boundaries, so no Deno or
 * network is needed. What is pinned:
 *
 *   - preview stays open to anyone holding the link (no auth header needed);
 *   - an anonymous caller is refused with 403 ACCOUNT_REQUIRED on a direct join
 *     AND on a ghost claim, and nothing is written or spent;
 *   - a real account joins, via the single atomic RPC;
 *   - the database's own refusal (a modified path that skipped the early check)
 *     comes back as the same 403, not a 500;
 *   - an anonymous caller already in the group still gets in (nobody is removed).
 */

import { describe, expect, it, vi } from 'vitest';

import { signClaim } from '../_shared/claimToken.ts';
import {
  ACCOUNT_REQUIRED,
  handleInviteAccept,
  LEFT_GROUP,
  PHONE_REQUIRED,
  REMOVED_FROM_GROUP,
  VENDOR_INVITE_FOR_MEMBER,
  type InviteAcceptDeps,
} from './handler.ts';

const INVITE = {
  id: 'inv-1',
  group_id: 'g-1',
  expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  revoked_at: null,
  max_uses: 10,
  use_count: 0,
};

interface Options {
  company?: boolean;
  /** The group's type when not a company; 'trip' by default. */
  groupType?: string;
  /** The caller's number and when it was confirmed. */
  phone?: string | null;
  phoneConfirmedAt?: string | null;
  vendorInvite?: boolean;
  /** The family_verified_members flag; on unless a test says it is off. */
  familyFlagOff?: boolean;
  anonymous?: boolean | null;
  noUser?: boolean;
  telegramChat?: number;
  telegramSource?: string | null;
  failEvents?: boolean;
  members?: { id: string; ghost_name: string | null; profile_id: string | null; role?: string }[];
  /** The vendor row's linked login, for a vendor invite. */
  vendorMemberId?: string | null;
  joinResult?: { data: unknown; error: { message: string } | null };
  claimResult?: { data: unknown; error: { message: string } | null };
}

function harness(options: Options = {}) {
  let taken = false;
  const rpc = vi.fn(async (name: string) => {
    if (name === 'waves_take_own_placeholder') {
      const ok = !taken;
      taken = true;
      return { data: ok, error: null };
    }
    if (name === 'waves_join_via_invite') {
      return options.joinResult ?? { data: { ok: true, member_id: 'm-new' }, error: null };
    }
    if (name === 'waves_request_member_claim') {
      return options.claimResult ?? { data: { ok: true, claim_id: 'c-1' }, error: null };
    }
    return { data: null, error: null };
  });
  const inserts: { table: string; row: unknown }[] = [];
  const table = (name: string) => {
    const state = { name };
    const chain: Record<string, unknown> = {};
    const self = () => chain;
    Object.assign(chain, {
      select: self,
      eq: self,
      is: self,
      maybeSingle: async () => ({
        data:
          state.name === 'telegram_chats'
            ? options.telegramChat === undefined
              ? null
              : { chat_id: options.telegramChat, source: options.telegramSource ?? null }
            : state.name === 'feature_flags'
              ? { enabled: !options.familyFlagOff }
              : state.name === 'invites'
                ? { ...INVITE, company_vendor_id: options.vendorInvite ? 'v-1' : null }
                : state.name === 'company_vendors'
                  ? { member_id: options.vendorMemberId ?? null }
                  : {
                      id: 'g-1',
                      name: 'Goa',
                      cover_emoji: null,
                      default_currency: 'INR',
                      type: options.company ? 'company' : (options.groupType ?? 'trip'),
                    },
        error: null,
      }),
      insert: async (row: unknown) => {
        if (state.name === 'app_events' && options.failEvents) throw new Error('db down');
        inserts.push({ table: state.name, row });
        return { data: null, error: null };
      },
      then: (resolve: (v: unknown) => unknown) =>
        resolve({ data: options.members ?? [], error: null }),
    });
    return chain;
  };
  const service = { from: vi.fn(table), rpc } as never;
  const caller = {
    auth: {
      getUser: async () =>
        options.noUser
          ? { data: { user: null }, error: { message: 'no' } }
          : {
              data: {
                user: {
                  id: 'u-1',
                  is_anonymous: options.anonymous ?? false,
                  phone: options.phone ?? '',
                  phone_confirmed_at: options.phoneConfirmedAt ?? null,
                  created_at: new Date().toISOString(),
                },
              },
              error: null,
            },
    },
  } as never;
  const deps: InviteAcceptDeps = {
    asCaller: () => caller,
    asService: () => service,
    enforceRateLimit: async () => undefined,
  };
  return { deps, rpc, inserts };
}

const post = (body: unknown) =>
  new Request('https://fn.example/invite-accept', {
    method: 'POST',
    headers: { Authorization: 'Bearer jwt' },
    body: JSON.stringify(body),
  });

describe('invite-accept requires an account to join', () => {
  it('previews for anybody holding the link, without an auth header', async () => {
    const { deps } = harness({ noUser: true });
    const response = await handleInviteAccept(
      new Request('https://fn.example/invite-accept', {
        method: 'POST',
        body: JSON.stringify({ token: 't', mode: 'preview' }),
      }),
      deps,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).group.name).toBe('Goa');
  });

  it('refuses an anonymous direct join with 403 ACCOUNT_REQUIRED and spends nothing', async () => {
    const { deps, rpc, inserts } = harness({ anonymous: true });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe(ACCOUNT_REQUIRED);
    expect(rpc).not.toHaveBeenCalled();
    expect(inserts).toEqual([]);
  });

  it('refuses an anonymous ghost claim the same way', async () => {
    const { deps, rpc } = harness({
      anonymous: true,
      members: [{ id: 'ghost-1', ghost_name: 'Ravi', profile_id: null }],
    });
    const response = await handleInviteAccept(
      post({ token: 't', mode: 'join', claimMemberId: 'ghost-1' }),
      deps,
    );
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe(ACCOUNT_REQUIRED);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('lets a real account join through the atomic RPC', async () => {
    const { deps, rpc } = harness({ anonymous: false });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.memberId).toBe('m-new');
    expect(rpc).toHaveBeenCalledWith('waves_join_via_invite', {
      p_invite_id: 'inv-1',
      p_profile_id: 'u-1',
    });
  });

  it('maps the database refusal to the same 403 (a path that skipped the early check)', async () => {
    const { deps } = harness({
      anonymous: false, // the token claimed a real account; the database knows better
      joinResult: { data: { ok: false, reason: 'ACCOUNT_REQUIRED' }, error: null },
    });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe(ACCOUNT_REQUIRED);
  });

  it('maps a trigger exception to 403 rather than a 500', async () => {
    const { deps } = harness({
      joinResult: { data: null, error: { message: 'ACCOUNT_REQUIRED: sign up' } },
    });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(403);
  });

  it('maps REMOVED on a direct join to 403 REMOVED_FROM_GROUP with the ask-an-admin message', async () => {
    const { deps, inserts } = harness({
      joinResult: { data: { ok: false, reason: 'REMOVED' }, error: null },
    });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.code).toBe(REMOVED_FROM_GROUP);
    expect(body.message).toBe('You were removed from this group. Ask an admin for a new invite.');
    expect(inserts).toEqual([]);
  });

  it('keeps the REMOVED code for a not-employed company person but says who to ask', async () => {
    const { deps } = harness({
      joinResult: { data: { ok: false, reason: 'REMOVED', not_employed: true }, error: null },
    });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.code).toBe(REMOVED_FROM_GROUP);
    expect(body.message).toContain('NOT_EMPLOYED');
  });

  it('maps LEFT on a direct join and on a ghost claim to 403 LEFT_GROUP', async () => {
    const direct = harness({ joinResult: { data: { ok: false, reason: 'LEFT' }, error: null } });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), direct.deps);
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.code).toBe(LEFT_GROUP);
    expect(body.message).toBe('You left this group. Ask a member to send you a new invite link.');
    const claim = harness({
      members: [{ id: 'ghost-1', ghost_name: 'Ravi', profile_id: null }],
      claimResult: { data: { ok: false, reason: 'LEFT' }, error: null },
    });
    const claimed = await handleInviteAccept(
      post({ token: 't', mode: 'join', claimMemberId: 'ghost-1' }),
      claim.deps,
    );
    expect((await claimed.json()).code).toBe(LEFT_GROUP);
  });

  it('maps REMOVED on a ghost claim the same way', async () => {
    const { deps, inserts } = harness({
      members: [{ id: 'ghost-1', ghost_name: 'Ravi', profile_id: null }],
      claimResult: { data: { ok: false, reason: 'REMOVED' }, error: null },
    });
    const response = await handleInviteAccept(
      post({ token: 't', mode: 'join', claimMemberId: 'ghost-1' }),
      deps,
    );
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe(REMOVED_FROM_GROUP);
    expect(inserts).toEqual([]);
  });

  it('still lets an anonymous caller who is already a member in (nobody is removed)', async () => {
    const { deps, rpc } = harness({
      anonymous: true,
      members: [{ id: 'm-old', ghost_name: null, profile_id: 'u-1' }],
    });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.alreadyMember).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('answers 401 when there is no user at all', async () => {
    const { deps } = harness({ noUser: true });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(401);
  });
});

it('company preview reveals neither roster count nor claimable placeholders', async () => {
  const { deps, rpc } = harness({
    company: true,
    noUser: true,
    members: [{ id: 'private-ghost', ghost_name: 'Private colleague', profile_id: null }],
  });
  const response = await handleInviteAccept(post({ token: 't', mode: 'preview' }), deps);
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.group.type).toBe('company');
  expect(body.memberCount).toBe(0);
  expect(body.claimable).toEqual([]);
  expect(JSON.stringify(body)).not.toContain('Private colleague');
  expect(rpc).not.toHaveBeenCalled();
});

it('a vendor invite joins through the same RPC and says so, so the app opens their ledger', async () => {
  const { deps, rpc } = harness({ company: true, vendorInvite: true });
  const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
  expect(response.status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('waves_join_via_invite', {
    p_invite_id: 'inv-1',
    p_profile_id: 'u-1',
  });
  expect((await response.json()).vendor).toBe(true);
  const plain = await handleInviteAccept(
    post({ token: 't', mode: 'join' }),
    harness({ company: true }).deps,
  );
  expect((await plain.json()).vendor).toBeUndefined();
});

it('a join that took the placeholder added with your own address is logged as a claim', async () => {
  const { deps, inserts } = harness({
    joinResult: { data: { ok: true, member_id: 'm-sam', claimed: true }, error: null },
  });
  const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
  expect(await response.json()).toMatchObject({ memberId: 'm-sam', claimed: true });
  expect(inserts.find((entry) => entry.table === 'activity_log')?.row).toMatchObject({
    verb: 'claimed',
    object_id: 'm-sam',
    payload: { via: 'contact_match' },
  });
});

it('picking your own name when it was added with your address joins at once, not "waiting"', async () => {
  const { deps } = harness({
    members: [{ id: 'm-sam', ghost_name: 'Sam', profile_id: null }],
    claimResult: { data: { ok: true, claimed: true, member_id: 'm-sam' }, error: null },
  });
  const response = await handleInviteAccept(
    post({ token: 't', mode: 'join', claimMemberId: 'm-sam' }),
    deps,
  );
  const body = await response.json();
  expect(body).toMatchObject({ memberId: 'm-sam', claimed: true });
  expect(body.pending).toBeUndefined();
});

describe('a Telegram claim token is the only way to take a ghost without an admin', () => {
  const SECRET = 'claim-secret';
  const ghosts = [
    { id: 'm-sam', ghost_name: 'Sam', profile_id: null },
    { id: 'm-ravi', ghost_name: 'Ravi', profile_id: null },
  ];
  const withSecret = (h: ReturnType<typeof harness>) => ({ ...h.deps, claimSecret: SECRET });
  const join = (token: string, claimMemberId = 'm-sam') =>
    post({ token, mode: 'join', claimMemberId });

  it('without a token the claim still waits for an admin: nothing is taken', async () => {
    const h = harness({ members: ghosts, telegramChat: -100 });
    const body = await (await handleInviteAccept(join('t'), withSecret(h))).json();
    expect(body.pending).toBe(true);
    expect(h.rpc).not.toHaveBeenCalledWith('waves_take_own_placeholder', expect.anything());
  });

  it('a valid token takes exactly the ghost it names, and preview offers only that ghost', async () => {
    const h = harness({ members: ghosts, telegramChat: -100 });
    const token = `t~${await signClaim(SECRET, { memberId: 'm-sam', chatId: -100 }, Date.now())}`;
    const preview = await (
      await handleInviteAccept(post({ token, mode: 'preview' }), withSecret(h))
    ).json();
    expect(preview.claimable).toEqual([{ memberId: 'm-sam', name: 'Sam' }]);
    const body = await (await handleInviteAccept(join(token), withSecret(h))).json();
    expect(body).toMatchObject({ memberId: 'm-sam', claimed: true });
  });

  it('a token for one ghost cannot take another', async () => {
    const h = harness({ members: ghosts, telegramChat: -100 });
    const token = `t~${await signClaim(SECRET, { memberId: 'm-sam', chatId: -100 }, Date.now())}`;
    const body = await (await handleInviteAccept(join(token, 'm-ravi'), withSecret(h))).json();
    expect(body.pending).toBe(true);
    expect(h.rpc).not.toHaveBeenCalledWith('waves_take_own_placeholder', expect.anything());
  });

  it('rejects a forged, expired, wrong-secret or wrong-chat token', async () => {
    const good = await signClaim(SECRET, { memberId: 'm-sam', chatId: -100 }, Date.now());
    const expired = await signClaim(
      SECRET,
      { memberId: 'm-sam', chatId: -100 },
      Date.now() - 3_600_000,
    );
    const otherSecret = await signClaim('other', { memberId: 'm-sam', chatId: -100 }, Date.now());
    const otherChat = await signClaim(SECRET, { memberId: 'm-sam', chatId: -999 }, Date.now());
    const forged = good.replace('m-sam', 'm-ravi');
    for (const bad of [expired, otherSecret, otherChat, forged]) {
      const h = harness({ members: ghosts, telegramChat: -100 });
      const body = await (await handleInviteAccept(join(`t~${bad}`), withSecret(h))).json();
      expect(body.pending).toBe(true);
      expect(h.rpc).not.toHaveBeenCalledWith('waves_take_own_placeholder', expect.anything());
    }
  });

  it('records bot_claim_completed with the chat source, once, when the token is redeemed', async () => {
    const h = harness({ members: ghosts, telegramChat: -100, telegramSource: 'reddit_dec' });
    const token = `t~${await signClaim(SECRET, { memberId: 'm-sam', chatId: -100 }, Date.now())}`;
    await handleInviteAccept(join(token), withSecret(h));
    const events = h.inserts.filter((i) => i.table === 'app_events');
    expect(events).toHaveLength(1);
    expect(events[0]!.row).toMatchObject({
      name: 'bot_claim_completed',
      profile_id: 'u-1',
      props: { source: 'reddit_dec' },
    });
    // A replay is refused and records nothing more.
    await handleInviteAccept(join(token), withSecret(h));
    expect(h.inserts.filter((i) => i.table === 'app_events')).toHaveLength(1);
  });

  it('records no event for an unverified claim, and a failing event never fails the claim', async () => {
    const plain = harness({ members: ghosts, telegramChat: -100 });
    await handleInviteAccept(join('t'), withSecret(plain));
    expect(plain.inserts.some((i) => i.table === 'app_events')).toBe(false);

    const h = harness({ members: ghosts, telegramChat: -100, failEvents: true });
    const token = `t~${await signClaim(SECRET, { memberId: 'm-sam', chatId: -100 }, Date.now())}`;
    const res = await handleInviteAccept(join(token), withSecret(h));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ memberId: 'm-sam', claimed: true });
  });

  it('works once: a replay finds the place already taken', async () => {
    const h = harness({ members: ghosts, telegramChat: -100 });
    const token = `t~${await signClaim(SECRET, { memberId: 'm-sam', chatId: -100 }, Date.now())}`;
    expect((await handleInviteAccept(join(token), withSecret(h))).status).toBe(200);
    const second = await handleInviteAccept(join(token), withSecret(h));
    expect(second.status).toBe(409);
  });
});

// The join screen pre-selects the placeholder whose name fits the joiner's ("Salath
// Joseph" -> "Joseph"). Pre-selecting changes nothing server-side: it is the same
// claimMemberId path, so the same rules hold.
describe('a name-matched claim (duplicate-members prompt) follows the existing claim rules', () => {
  const members = [
    { id: 'm-joseph', ghost_name: 'Joseph', profile_id: null },
    { id: 'm-vivian', ghost_name: 'Vivian Anthony', profile_id: 'p-vivin' },
  ];
  const claim = (claimMemberId: string) =>
    post({ token: 't', mode: 'join', claimMemberId, displayName: 'Salath Joseph' });

  it('claiming the placeholder only asks an admin: nobody is taken or added', async () => {
    const h = harness({ members });
    const body = await (await handleInviteAccept(claim('m-joseph'), h.deps)).json();
    expect(body).toMatchObject({ pending: true, claimId: 'c-1' });
    expect(h.rpc).toHaveBeenCalledWith(
      'waves_request_member_claim',
      expect.objectContaining({ p_member_id: 'm-joseph', p_name: 'Salath Joseph' }),
    );
    expect(h.rpc).not.toHaveBeenCalledWith('waves_take_own_placeholder', expect.anything());
    expect(h.rpc).not.toHaveBeenCalledWith('waves_join_via_invite', expect.anything());
  });

  it('a placeholder somebody already claimed is refused and never reaches the claim RPC', async () => {
    const h = harness({ members });
    const res = await handleInviteAccept(claim('m-vivian'), h.deps);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('NOT_CLAIMABLE');
    expect(h.rpc).not.toHaveBeenCalledWith('waves_request_member_claim', expect.anything());
  });

  it('"I\'m new" (no claim) is the plain join and takes nobody\'s place', async () => {
    const h = harness({ members });
    const body = await (
      await handleInviteAccept(post({ token: 't', mode: 'join', claimMemberId: null }), h.deps)
    ).json();
    expect(body).toMatchObject({ memberId: 'm-new', claimed: false });
    expect(h.rpc).not.toHaveBeenCalledWith('waves_request_member_claim', expect.anything());
  });
});

describe('a vendor invite opened by somebody already in the company', () => {
  it('an owner, manager or employee is refused clearly; nothing is linked or used up', async () => {
    const { deps, rpc, inserts } = harness({
      company: true,
      vendorInvite: true,
      members: [{ id: 'm-staff', ghost_name: null, profile_id: 'u-1', role: 'member' }],
    });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe(VENDOR_INVITE_FOR_MEMBER);
    expect(rpc).not.toHaveBeenCalled();
    expect(inserts).toEqual([]);
  });

  it("another vendor's login is refused too", async () => {
    const { deps } = harness({
      company: true,
      vendorInvite: true,
      vendorMemberId: 'm-other',
      members: [{ id: 'm-vendor', ghost_name: null, profile_id: 'u-1', role: 'vendor' }],
    });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect((await response.json()).code).toBe(VENDOR_INVITE_FOR_MEMBER);
  });

  it("this vendor's own login reopening the link just opens their ledger", async () => {
    const { deps } = harness({
      company: true,
      vendorInvite: true,
      vendorMemberId: 'm-vendor',
      members: [{ id: 'm-vendor', ghost_name: null, profile_id: 'u-1', role: 'vendor' }],
    });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.alreadyMember).toBe(true);
    expect(body.vendor).toBe(true);
  });
});

describe('a family or a couple needs a verified phone number to join', () => {
  for (const groupType of ['home', 'couple']) {
    it(`refuses a ${groupType} joiner with no verified number, spending nothing`, async () => {
      const { deps, rpc, inserts } = harness({ groupType, phone: '447700900001' });
      const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe(PHONE_REQUIRED);
      expect(rpc).not.toHaveBeenCalled();
      expect(inserts).toEqual([]);
    });
  }

  it('lets a verified number join a family', async () => {
    const { deps, rpc } = harness({
      groupType: 'home',
      phone: '447700900001',
      phoneConfirmedAt: new Date().toISOString(),
    });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('waves_join_via_invite', expect.anything());
  });

  for (const groupType of ['home', 'couple']) {
    it(`lets an older app join a ${groupType} without a number while the flag is off`, async () => {
      const { deps, rpc } = harness({ groupType, phone: '', familyFlagOff: true });
      const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
      expect(response.status).toBe(200);
      expect(rpc).toHaveBeenCalledWith('waves_join_via_invite', expect.anything());
    });
  }

  it('does not ask for a number to join a trip', async () => {
    const { deps } = harness({ groupType: 'trip' });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(200);
  });

  it('maps the membership trigger refusal to the same 403', async () => {
    const { deps } = harness({
      joinResult: { data: null, error: { message: 'FAMILY_NEEDS_PHONE: add and verify' } },
    });
    const response = await handleInviteAccept(post({ token: 't', mode: 'join' }), deps);
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe(PHONE_REQUIRED);
  });
});
