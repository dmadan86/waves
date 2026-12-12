import { describe, expect, it } from 'vitest';

import {
  canManageDependent,
  canSetRelationship,
  dependentAge,
  DependentProblem,
  dependentSpending,
  emptyMirror,
  FAMILY_RELATIONSHIPS,
  hasFamilyRelationships,
  materialiseDependents,
  materialiseExpenseDependents,
  materialiseMembers,
  readFamilyRelationship,
  reconcile,
  SyncTable,
  validateDependent,
  type QueuedMutation,
} from '../src';

const GROUP = 'g-family';

function queued(seq: number, kind: string, payload: unknown, rejected = false): QueuedMutation {
  return {
    clientMutationId: `m-${seq}`,
    kind: kind as QueuedMutation['kind'],
    groupId: GROUP,
    clientCreatedAt: `2026-12-12T10:00:0${seq}Z`,
    payload,
    seq,
    attempts: 0,
    nextAttemptAt: 0,
    rejection: rejected ? { code: 'NOT_ALLOWED' as never, message: 'no' } : null,
  };
}

describe('relationship rules', () => {
  it('matches the server set, in picker order', () => {
    expect(FAMILY_RELATIONSHIPS).toEqual([
      'wife',
      'husband',
      'partner',
      'son',
      'daughter',
      'father',
      'mother',
      'father_in_law',
      'mother_in_law',
      'brother',
      'sister',
      'grandparent',
      'other',
    ]);
    expect(readFamilyRelationship('mother_in_law')).toBe('mother_in_law');
    expect(readFamilyRelationship('cousin')).toBeNull();
    expect(readFamilyRelationship(null)).toBeNull();
  });

  it('exists in Family groups only', () => {
    expect(hasFamilyRelationships('home')).toBe(true);
    expect(hasFamilyRelationships('couple')).toBe(false);
    expect(hasFamilyRelationships('trip')).toBe(false);
    expect(hasFamilyRelationships(undefined)).toBe(false);
  });

  it('lets an admin label anyone and a member only themselves', () => {
    expect(
      canSetRelationship({ viewerMemberId: 'a', viewerIsAdmin: true, targetMemberId: 'b' }),
    ).toBe(true);
    expect(
      canSetRelationship({ viewerMemberId: 'a', viewerIsAdmin: false, targetMemberId: 'a' }),
    ).toBe(true);
    expect(
      canSetRelationship({ viewerMemberId: 'a', viewerIsAdmin: false, targetMemberId: 'b' }),
    ).toBe(false);
    expect(
      canSetRelationship({ viewerMemberId: null, viewerIsAdmin: true, targetMemberId: 'b' }),
    ).toBe(false);
  });

  it('lets the adder and an admin manage a dependent', () => {
    expect(canManageDependent({ viewerMemberId: 'a', viewerIsAdmin: false, createdBy: 'a' })).toBe(
      true,
    );
    expect(canManageDependent({ viewerMemberId: 'a', viewerIsAdmin: true, createdBy: 'b' })).toBe(
      true,
    );
    expect(canManageDependent({ viewerMemberId: 'a', viewerIsAdmin: false, createdBy: 'b' })).toBe(
      false,
    );
    expect(canManageDependent({ viewerMemberId: 'a', viewerIsAdmin: false, createdBy: null })).toBe(
      false,
    );
  });
});

describe('validateDependent', () => {
  it('cleans the name and reads the birth year', () => {
    expect(
      validateDependent({ name: '  Aarav   K ', relationship: 'son', birthYear: '2018' }, 2026),
    ).toEqual({ ok: true, value: { name: 'Aarav K', relationship: 'son', birthYear: 2018 } });
    expect(
      validateDependent({ name: 'Meera', relationship: 'daughter', birthYear: '' }, 2026),
    ).toMatchObject({ ok: true, value: { birthYear: null } });
  });

  it('names the first problem', () => {
    const problem = (input: Parameters<typeof validateDependent>[0]) => {
      const result = validateDependent(input, 2026);
      return result.ok ? null : result.problem;
    };
    expect(problem({ name: '   ', relationship: 'son' })).toBe(DependentProblem.NameEmpty);
    expect(problem({ name: 'x'.repeat(61), relationship: 'son' })).toBe(
      DependentProblem.NameTooLong,
    );
    expect(problem({ name: 'Kid', relationship: 'wife' })).toBe(DependentProblem.Relationship);
    expect(problem({ name: 'Kid', relationship: 'son', birthYear: '18' })).toBe(
      DependentProblem.BirthYear,
    );
    expect(problem({ name: 'Kid', relationship: 'son', birthYear: 2030 })).toBe(
      DependentProblem.BirthYear,
    );
    expect(problem({ name: 'Kid', relationship: 'son', birthYear: 1899 })).toBe(
      DependentProblem.BirthYear,
    );
  });

  it('works out an age', () => {
    expect(dependentAge(2018, 2026)).toBe(8);
    expect(dependentAge(null, 2026)).toBeNull();
  });
});

describe('dependentSpending', () => {
  const tags = new Map([
    ['e1', 'kid-a'],
    ['e2', 'kid-a'],
    ['e3', 'kid-b'],
    ['e4', 'kid-a'],
  ]);
  const expenses = [
    { id: 'e1', date: '2026-12-03', currency: 'INR', amount: '150000' },
    { id: 'e2', date: '2026-11-20', currency: 'INR', amount: '50000' },
    { id: 'e3', date: '2026-12-05', currency: 'INR', amount: '99900' },
    { id: 'e4', date: '2026-12-09', currency: 'USD', amount: 2500n },
    { id: 'e5', date: '2026-12-09', currency: 'INR', amount: '700' },
  ];

  it('totals the tagged bills per currency, this month and all time', () => {
    const spent = dependentSpending(expenses, tags, 'kid-a', '2026-12-12');
    expect(spent.count).toBe(3);
    expect(spent.thisMonth).toEqual(
      new Map([
        ['INR', 150000n],
        ['USD', 2500n],
      ]),
    );
    expect(spent.allTime).toEqual(
      new Map([
        ['INR', 200000n],
        ['USD', 2500n],
      ]),
    );
  });

  it('is empty for a kid nothing was tagged for', () => {
    const spent = dependentSpending(expenses, tags, 'kid-z', '2026-12-12');
    expect(spent.count).toBe(0);
    expect(spent.allTime.size).toBe(0);
  });
});

describe('mirror: dependents, tags and relationships', () => {
  const pulled = reconcile(emptyMirror(), [
    {
      table: SyncTable.GroupMembers,
      groupId: GROUP,
      seq: 1,
      row: { id: 'm-1', group_id: GROUP, profile_id: 'p-1', ghost_name: null, left_at: null },
    },
    {
      table: SyncTable.GroupDependents,
      groupId: GROUP,
      seq: 2,
      row: {
        id: 'kid-a',
        group_id: GROUP,
        name: 'Aarav',
        relationship: 'son',
        birth_year: 2018,
        created_by: 'm-1',
        created_at: '2026-12-01T00:00:00Z',
        deleted_at: null,
      },
    },
    {
      table: SyncTable.GroupDependents,
      groupId: GROUP,
      seq: 3,
      row: {
        id: 'kid-gone',
        group_id: GROUP,
        name: 'Gone',
        relationship: 'other',
        birth_year: null,
        created_by: 'm-1',
        created_at: '2026-12-01T00:00:00Z',
        deleted_at: '2026-12-02T00:00:00Z',
      },
    },
    {
      table: SyncTable.ExpenseDependents,
      groupId: GROUP,
      seq: 4,
      row: { id: 't-1', group_id: GROUP, expense_id: 'e1', dependent_id: 'kid-a' },
    },
    {
      table: SyncTable.ExpenseDependents,
      groupId: GROUP,
      seq: 5,
      row: { id: 't-2', group_id: GROUP, expense_id: 'e2', dependent_id: null },
    },
  ]).state;

  it('reads live dependents and drops tombstones', () => {
    const kids = materialiseDependents(pulled, [], { groupId: GROUP });
    expect(kids.map((k) => k.id)).toEqual(['kid-a']);
    expect(kids[0]).toMatchObject({ name: 'Aarav', birthYear: 2018, pending: false });
  });

  it('overlays a queued add, edit and remove; skips a refused one', () => {
    const kids = materialiseDependents(
      pulled,
      [
        queued(1, 'dependent.set', {
          id: 'kid-new',
          name: 'Meera',
          relationship: 'daughter',
          birthYear: null,
        }),
        queued(2, 'dependent.set', {
          id: 'kid-a',
          name: 'Aarav K',
          relationship: 'son',
          birthYear: 2018,
        }),
        queued(
          3,
          'dependent.set',
          {
            id: 'kid-refused',
            name: 'No',
            relationship: 'other',
            birthYear: null,
          },
          true,
        ),
        queued(4, 'dependent.remove', { id: 'kid-new' }),
      ],
      { groupId: GROUP, meId: 'm-1' },
    );
    expect(kids.map((k) => [k.id, k.name, k.pending])).toEqual([['kid-a', 'Aarav K', true]]);
  });

  it('reads tags and overlays queued tag changes', () => {
    expect(materialiseExpenseDependents(pulled, [], { groupId: GROUP })).toEqual(
      new Map([['e1', 'kid-a']]),
    );
    const tags = materialiseExpenseDependents(
      pulled,
      [
        queued(1, 'expense.dependent_set', { expenseId: 'e1', dependentId: null }),
        queued(2, 'expense.dependent_set', { expenseId: 'e3', dependentId: 'kid-a' }),
      ],
      { groupId: GROUP },
    );
    expect(tags).toEqual(new Map([['e3', 'kid-a']]));
  });

  it('overlays a queued relationship on the member', () => {
    const members = materialiseMembers(
      pulled,
      [queued(1, 'member.relationship_set', { memberId: 'm-1', relationship: 'wife' })],
      { groupId: GROUP },
    );
    expect(members[0]?.relationship).toBe('wife');
    const refused = materialiseMembers(
      pulled,
      [queued(1, 'member.relationship_set', { memberId: 'm-1', relationship: 'wife' }, true)],
      { groupId: GROUP },
    );
    expect(refused[0]?.relationship).toBeUndefined();
  });
});
