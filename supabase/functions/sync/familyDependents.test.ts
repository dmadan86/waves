/**
 * Family groups (A87): relationship labels, dependents and the "for" tag.
 *
 * Each mutation is a thin call to a definer RPC as the caller; who may do what
 * is decided there (20270409090000_family_relationships_dependents). What this
 * covers is the boundary: the arguments each RPC receives, that a malformed id
 * is refused before any call, and that a database refusal comes back as a
 * rejection carrying its own code rather than as a crash.
 *
 * Driven with a stubbed Supabase client: no Deno, no network, no database.
 */

import { describe, expect, it, vi } from 'vitest';

import { SyncSession } from './index.ts';

const OWNER = 'owner-profile-id';
const GROUP_ID = '99999999-8888-7777-6666-555555555555';
const MEMBER = '11111111-2222-3333-4444-555555555555';
const KID = '22222222-2222-3333-4444-555555555555';
const EXPENSE = '33333333-2222-3333-4444-555555555555';

function caller(error: { message: string } | null = null) {
  const rpc = vi.fn(() => Promise.resolve({ data: null, error }));
  return { client: { rpc } as never, rpc };
}

function service() {
  const from = vi.fn(() => {
    const builder: Record<string, unknown> = { insert: () => Promise.resolve({ error: null }) };
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.maybeSingle = () => Promise.resolve({ data: null, error: null });
    return builder;
  });
  return { from } as never;
}

function mutation(kind: string, payload: Record<string, unknown>) {
  return {
    clientMutationId: `${kind}-1`,
    kind,
    groupId: GROUP_ID,
    seq: 1,
    clientCreatedAt: '2026-12-12T10:00:00.000Z',
    payload,
  } as never;
}

async function run(kind: string, payload: Record<string, unknown>, error?: { message: string }) {
  const scoped = caller(error ?? null);
  const session = new SyncSession(scoped.client, service(), OWNER);
  const outcome = await session.apply(mutation(kind, payload));
  return { outcome: outcome as { status: string; code?: string }, rpc: scoped.rpc };
}

describe('family mutations', () => {
  it('sets and clears a relationship', async () => {
    const set = await run('member.relationship_set', { memberId: MEMBER, relationship: 'wife' });
    expect(set.rpc).toHaveBeenCalledWith('waves_set_member_relationship', {
      p_group_id: GROUP_ID,
      p_member_id: MEMBER,
      p_relationship: 'wife',
    });
    const clear = await run('member.relationship_set', { memberId: MEMBER, relationship: null });
    expect(clear.rpc).toHaveBeenCalledWith(
      'waves_set_member_relationship',
      expect.objectContaining({ p_relationship: null }),
    );
  });

  it('adds, edits and removes a dependent', async () => {
    const set = await run('dependent.set', {
      id: KID,
      name: 'Aarav',
      relationship: 'son',
      birthYear: 2018,
    });
    expect(set.rpc).toHaveBeenCalledWith('waves_group_dependent_set', {
      p_group_id: GROUP_ID,
      p_id: KID,
      p_name: 'Aarav',
      p_relationship: 'son',
      p_birth_year: 2018,
    });
    const remove = await run('dependent.remove', { id: KID });
    expect(remove.rpc).toHaveBeenCalledWith('waves_group_dependent_remove', {
      p_group_id: GROUP_ID,
      p_id: KID,
    });
  });

  it('tags and untags an expense', async () => {
    const tag = await run('expense.dependent_set', { expenseId: EXPENSE, dependentId: KID });
    expect(tag.rpc).toHaveBeenCalledWith('waves_expense_dependent_set', {
      p_group_id: GROUP_ID,
      p_expense_id: EXPENSE,
      p_dependent_id: KID,
    });
    const clear = await run('expense.dependent_set', { expenseId: EXPENSE, dependentId: null });
    expect(clear.rpc).toHaveBeenCalledWith(
      'waves_expense_dependent_set',
      expect.objectContaining({ p_dependent_id: null }),
    );
  });

  it('refuses a malformed id or birth year without calling the database', async () => {
    const badId = await run('dependent.set', {
      id: 'not-a-uuid',
      name: 'Aarav',
      relationship: 'son',
      birthYear: null,
    });
    expect(badId.outcome.status).toBe('rejected');
    expect(badId.rpc).not.toHaveBeenCalled();

    const badYear = await run('dependent.set', {
      id: KID,
      name: 'Aarav',
      relationship: 'son',
      birthYear: '2018',
    });
    expect(badYear.outcome.status).toBe('rejected');
    expect(badYear.rpc).not.toHaveBeenCalled();
  });

  it("passes the database's refusal through with its code", async () => {
    const refused = await run(
      'member.relationship_set',
      { memberId: MEMBER, relationship: 'son' },
      { message: "NOT_ALLOWED: only an admin can set somebody else's relationship" },
    );
    expect(refused.outcome.status).toBe('rejected');
    expect(refused.outcome.code).toBe('NOT_ALLOWED');
  });
});
