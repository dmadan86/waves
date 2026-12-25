/**
 * The client the web app talks to, over the in-memory project. Two failures are
 * chased here above all: a write that changed nothing but reported success, and
 * a guest who loses their groups by signing up the wrong way.
 */

import { createClient } from '@supabase/supabase-js';
import {
  balanceRows,
  expenseRow,
  expenseRows,
  fakeSupabase,
  groupRow,
  memberRows,
  PEOPLE,
  settlementRows,
  testUuid,
  WORLD,
  type FakeSupabase,
} from '@waves/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  actorName,
  computeLedger,
  createWavesClient,
  groupLabel,
  memberName,
  WavesApiError,
  type Expense,
  type MemberRow,
  type Settlement,
} from '../src/index';

const { trip, flat, couple, dinner } = WORLD;
const ME = PEOPLE.aiko;

let backend: FakeSupabase;
let waves: ReturnType<typeof createWavesClient>;
beforeEach(() => {
  backend = fakeSupabase();
  const groups = [trip, flat, couple, dinner];
  backend.tables = {
    groups: groups.map((g) => groupRow(g)),
    group_members: groups.flatMap((g) => memberRows(g)),
    expenses: groups.flatMap((g) => expenseRows(g)),
    settlements: groups.flatMap((g) => settlementRows(g)),
    group_balances: groups.flatMap((g) => balanceRows(g)),
  };
  const supabase = createClient(backend.url, 'anon', {
    global: { fetch: backend.fetch },
    auth: { persistSession: false },
  });
  vi.spyOn(supabase.auth, 'getUser').mockResolvedValue({
    data: { user: { id: ME.id } },
    error: null,
  } as never);
  waves = createWavesClient({ supabase });
});

const group = (id: string) => backend.tables.groups!.find((g) => g.id === id)!;
const sent = (name: string) => backend.callsTo(name).at(-1)!.body as Record<string, unknown>;

describe('a write that matched no row', () => {
  const nobody = testUuid(0x99, 1);
  it.each([
    ['a group', () => waves.updateGroup(nobody, { name: 'x' })],
    ['a member', () => waves.updateMember(nobody, { ghost_name: 'x' })],
    ['leaving', () => waves.leaveGroup(nobody)],
    ['a category', () => waves.deleteCategoryTag(nobody)],
    ['a profile', () => waves.updateProfile({})],
    [
      'a privacy setting',
      () =>
        waves.saveDiscovery({
          discoverableByPhone: false,
          discoverableByEmail: false,
          contactVisibility: 'nobody',
        }),
    ],
  ])('is an error, not a success: %s', async (_what, write) => {
    await expect(write()).rejects.toBeInstanceOf(WavesApiError);
  });

  it('is told apart when somebody else changed the group first', async () => {
    await expect(
      waves.updateGroup(trip.id, { name: 'Old idea' }, { ifUpdatedSeq: 6 }),
    ).rejects.toMatchObject({ code: 'stale_revision' });
    expect(group(trip.id).name).toBe(trip.name);
    await waves.updateGroup(trip.id, { name: '大阪' }, { ifUpdatedSeq: 7 });
    expect(group(trip.id).name).toBe('大阪');
  });
});

describe('what is shown', () => {
  it('leaves deleted groups out everywhere, archived ones off the front page', async () => {
    group(trip.id).deleted_at = '2026-10-01T00:00:00.000Z';
    group(flat.id).archived_at = '2026-10-01T00:00:00.000Z';
    const ids = (rows: { id: string }[]) => rows.map((g) => g.id).sort();
    expect(ids(await waves.myGroups())).toEqual([couple.id, dinner.id]);
    expect(ids(await waves.allGroups())).toEqual([flat.id, couple.id, dinner.id]);
    expect(await waves.group(trip.id)).toBeNull();
    expect(await waves.groupRow(trip.id)).toBeNull();
  });

  it('leaves out who has left, except where old bills need their name', async () => {
    const gone = backend.tables.group_members!.find((m) => m.id === trip.m.kavin)!;
    gone.left_at = '2026-10-01T00:00:00.000Z';
    const ids = (rows: { id: string }[]) => rows.map((m) => m.id);
    expect(ids(await waves.members(trip.id))).not.toContain(trip.m.kavin);
    expect(ids(await waves.allMembers(trip.id))).toContain(trip.m.kavin);
    const byGroup = await waves.membersByGroup();
    expect(ids(byGroup.get(trip.id)!)).not.toContain(trip.m.kavin);
    expect(byGroup.get(flat.id)).toHaveLength(flat.members.length);
  });

  it('gives me my own balances only, without the membership used to find them', async () => {
    const mine = await waves.myBalances(ME.id);
    expect(mine.length).toBeGreaterThan(1);
    for (const row of mine) {
      expect(row.member_id).toBe(trip.m.aiko);
      expect(row).not.toHaveProperty('member');
    }
  });

  it.each([
    ['trip', trip],
    ['flat', flat],
    ['couple', couple],
    ['dinner', dinner],
  ])('works out the same balances for the %s as the database', async (_name, g) => {
    const expenses = (await waves.expenses(g.id)) as Expense[];
    const settlements = (await waves.settlements(g.id)) as Settlement[];
    const ledger = computeLedger(expenses, settlements, g.currency);
    const stored = balanceRows(g).filter((b) => b.currency === g.currency);
    expect(stored.length).toBeGreaterThan(0);
    for (const row of stored) {
      expect(ledger.balances.get(row.member_id)).toBe(BigInt(row.balance));
    }
  });

  it('fails instead of showing an empty list when the read failed', async () => {
    backend.refuse.expenses = { error: { message: 'timeout' }, status: 500 };
    await expect(waves.expenses(trip.id)).rejects.toThrow('timeout');
  });
});

describe('money on the way out', () => {
  it('is a decimal string, exact beyond what a number can hold', async () => {
    backend.rpcs.waves_record_settlement = () => ({ data: 'settlement-1' });
    const expense = expenseRow(trip.expenses[0]!);
    const id = await waves.recordSettlement({
      groupId: trip.id,
      fromMemberId: trip.m.kavin,
      toMemberId: trip.m.aiko,
      amount: 9_007_199_254_740_993n,
      rail: 'paypay',
      currency: 'JPY',
      note: '  ありがとう ',
      allocations: [{ expenseId: expense.id, amount: 1n }],
      clientMutationId: testUuid(0x98, 1),
    });
    expect(id).toBe('settlement-1');
    expect(sent('waves_record_settlement')).toMatchObject({
      p_from_member_id: trip.m.kavin,
      p_to_member_id: trip.m.aiko,
      p_amount: '9007199254740993',
      p_method: 'other',
      p_rail: 'paypay',
      p_note: 'ありがとう',
      p_allocations: [{ expenseId: expense.id, amount: '1' }],
      p_client_mutation_id: testUuid(0x98, 1),
    });
  });

  it('tells a budget of nothing from no budget', async () => {
    backend.rpcs.waves_set_group_budget = () => ({ data: null });
    await waves.setGroupBudget({ groupId: trip.id, amountMinor: 0n });
    expect(sent('waves_set_group_budget').p_amount_minor).toBe('0');
    await waves.setGroupBudget({ groupId: trip.id, amountMinor: null });
    expect(sent('waves_set_group_budget').p_amount_minor).toBeNull();
  });
});

it('shows a function’s own words, not "non-2xx status code"', async () => {
  backend.functions['invite-accept'] = () => ({
    status: 410,
    body: { code: 'INVITE_EXPIRED', message: 'This invite has expired' },
  });
  await expect(waves.previewInvite('token')).rejects.toMatchObject({
    message: 'This invite has expired',
    code: 'INVITE_EXPIRED',
  });
});

it('muting twice, then unmuting, keeps one row', async () => {
  await waves.setGroupMuted(trip.id, ME.id, true);
  await waves.setGroupMuted(trip.id, ME.id, true);
  expect(await waves.groupMuted(trip.id, ME.id)).toBe(true);
  await waves.setGroupMuted(trip.id, ME.id, false);
  expect(await waves.groupMuted(trip.id, ME.id)).toBe(false);
  expect(backend.tables.group_mutes).toHaveLength(1);
});

it('does not send a comment with nothing in it', async () => {
  const input = { groupId: trip.id, expenseId: trip.expenses[0]!.id, commentId: testUuid(0x97, 1) };
  expect(await waves.addExpenseComment({ ...input, body: '  \n ' })).toBeNull();
  expect(await waves.editExpenseComment(input.commentId, ' ')).toBe(false);
  expect(backend.calls).toHaveLength(0);
});

describe('signing in', () => {
  const PASSWORD = 'correct horse battery staple 9!';
  function auth(user: { is_anonymous: boolean } | null) {
    const ok = () => vi.fn().mockResolvedValue({ data: { session: null }, error: null });
    const calls = {
      getSession: vi.fn().mockResolvedValue({
        data: { session: user ? { user: { id: ME.id, ...user } } : null },
      }),
      linkIdentity: ok(),
      signInWithOAuth: ok(),
      signInWithIdToken: ok(),
      updateUser: ok(),
      signUp: ok(),
      signInWithPassword: ok(),
      verifyOtp: ok(),
      signOut: ok(),
    };
    return calls;
  }
  const client = (calls: ReturnType<typeof auth>, rpc?: unknown) =>
    createWavesClient({ supabase: { auth: calls, rpc } as never });

  it('a guest keeps their account: Google is linked, a password added', async () => {
    const calls = auth({ is_anonymous: true });
    await client(calls).signInWithGoogle('https://app.example.com');
    await client(calls).withPassword(ME.email, PASSWORD, 'sign_up');
    expect(calls.linkIdentity).toHaveBeenCalledOnce();
    expect(calls.updateUser).toHaveBeenCalledWith({ email: ME.email, password: PASSWORD });
    expect(calls.signInWithOAuth).not.toHaveBeenCalled();
    expect(calls.signUp).not.toHaveBeenCalled();
  });

  it('a guest is never signed in over by the one-tap sheet', async () => {
    const calls = auth({ is_anonymous: true });
    await expect(client(calls).signInWithGoogleCredential('token', 'nonce')).rejects.toThrow(
      'google_credential_needs_redirect',
    );
    expect(calls.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('a stranger signs up, and is told when a code was mailed', async () => {
    const calls = auth(null);
    expect(await client(calls).withPassword(ME.email, PASSWORD, 'sign_up')).toEqual({
      confirmEmail: true,
    });
    expect(calls.signUp).toHaveBeenCalledOnce();
    await client(calls).signInWithGoogle('https://app.example.com');
    expect(calls.signInWithOAuth).toHaveBeenCalledOnce();
  });

  it('an unconfirmed account can use the sign-up code it was mailed', async () => {
    const calls = auth(null);
    calls.verifyOtp.mockImplementation(({ type }: { type: string }) =>
      Promise.resolve({ error: type === 'signup' ? null : { message: 'Token has expired' } }),
    );
    await client(calls).verifyEmailCode(ME.email, '123456');
    calls.verifyOtp.mockResolvedValue({ error: { message: 'Token has expired' } });
    await expect(client(calls).verifyEmailCode(ME.email, '123456')).rejects.toThrow('expired');
  });

  it('signing out the other devices ends their sessions too', async () => {
    const calls = auth({ is_anonymous: false });
    const rpc = vi.fn().mockResolvedValue({ data: 2, error: null });
    expect(await client(calls, rpc).signOutOtherDevices('this-one')).toBe(2);
    expect(rpc).toHaveBeenCalledWith('waves_sign_out_other_devices', { p_device_id: 'this-one' });
    expect(calls.signOut).toHaveBeenCalledWith({ scope: 'others' });
  });
});

describe('what people and groups are called', () => {
  const people = memberRows(trip) as unknown as MemberRow[];
  const maya = people.find((m) => m.id === trip.m.maya)!;

  it('says You for me and a ghost’s own name for a ghost', () => {
    expect(memberName(people[0]!, ME.id)).toBe('You');
    expect(memberName(people[0]!, PEOPLE.omar.id)).toBe(ME.name);
    expect(memberName(maya, ME.id)).toBe(PEOPLE.maya.name);
  });

  it('never calls a ghost You when nobody is signed in', () => {
    expect(memberName(maya, null)).toBe(PEOPLE.maya.name);
    expect(actorName(maya as never, null)).toBe(PEOPLE.maya.name);
    expect(actorName(null, ME.id)).toBe('Someone');
  });

  it('names a nameless group after who is still in it', () => {
    const label = (rows: MemberRow[], name: string | null = '  ') =>
      groupLabel({ name }, rows, ME.id);
    const [, second, third] = people;
    expect(label(people, 'Kyoto')).toBe('Kyoto');
    expect(label([people[0]!])).toBe('New group');
    expect(label(people.slice(0, 2))).toBe(`You and ${second!.profile!.display_name}`);
    expect(label(people.slice(0, 3))).toBe(
      `You, ${second!.profile!.display_name} and ${third!.profile!.display_name}`,
    );
    const left = { ...third!, left_at: '2026-10-01' };
    expect(label([people[0]!, second!, left])).toBe(`You and ${second!.profile!.display_name}`);
    expect(label(people)).toContain(`and ${people.length - 2} others`);
  });
});
