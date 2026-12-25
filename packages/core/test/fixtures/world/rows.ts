/**
 * The same groups as the database hands them over: snake_case, money as decimal
 * strings, embeds as PostgREST shapes them.
 */

import { computeNetBalances } from '../../../src/balances/index.js';
import { serialiseSplitParams } from '../../../src/split/wire.js';
import { PEOPLE, testUuid, type TestPerson } from './people.js';
import { snapshotsOf, type TestExpense, type TestGroup } from './scenarios.js';

const amounts = (map: Readonly<Record<string, bigint>>) =>
  Object.entries(map).map(([member_id, amount]) => ({ member_id, amount: amount.toString() }));

export function profileRow(person: TestPerson) {
  return {
    id: person.id,
    display_name: person.name,
    avatar_url: null,
    default_vpa: null,
    payment_rail: null,
    payment_handle: null,
    country_code: person.country,
    default_currency: person.currency,
    locale: person.locale,
  };
}

export function groupRow(group: TestGroup, over: Record<string, unknown> = {}) {
  return {
    id: group.id,
    name: group.name,
    type: group.type,
    country_code: group.country,
    default_currency: group.currency,
    simplify_debts: true,
    convert_to_group_currency: false,
    cover_emoji: null,
    photo_path: null,
    start_date: null,
    end_date: null,
    time_zone: 'UTC',
    units: null,
    archived_at: null,
    deleted_at: null,
    created_at: '2026-08-01T08:00:00.000Z',
    updated_seq: 7,
    ...over,
  };
}

export function memberRows(group: TestGroup) {
  return group.members.map((member, i) => {
    const person = Object.values(PEOPLE).find((p) => p.id === member.profileId);
    return {
      id: member.id,
      group_id: group.id,
      profile_id: member.profileId,
      ghost_name: member.profileId ? null : member.name,
      role: member.role,
      vpa: null,
      left_at: null as string | null,
      created_at: `2026-08-01T08:00:${String(i).padStart(2, '0')}.000Z`,
      profile: person ? profileRow(person) : null,
    };
  });
}

/** `expenses` with `currentVersion` embedded, as every client selects it. */
export function expenseRow(expense: TestExpense, createdAt = `${expense.date}T10:00:00.000Z`) {
  return {
    id: expense.id,
    group_id: expense.groupId,
    deleted_at: expense.deletedAt,
    created_at: createdAt,
    currentVersion: {
      id: testUuid(0x11, parseInt(expense.id.slice(-12), 16)),
      version_no: 1,
      description: expense.description,
      category: expense.category,
      category_meta: null,
      expense_date: expense.date,
      currency: expense.currency,
      amount: expense.amount.toString(),
      split_type: expense.params.kind,
      split_params: serialiseSplitParams(expense.params),
      location: null,
      fx: null,
      payers: amounts(expense.payers),
      shares: amounts(expense.shares),
    },
  };
}

export const expenseRows = (group: TestGroup) => group.expenses.map((e) => expenseRow(e));

export function settlementRows(group: TestGroup) {
  return group.settlements.map((s) => ({
    id: s.id,
    group_id: group.id,
    from_member_id: s.from,
    to_member_id: s.to,
    currency: s.currency,
    amount: s.amount.toString(),
    status: s.status as string,
    initiated_at: s.at,
    confirmed_at: s.status === 'confirmed' || s.status === 'auto_confirmed' ? s.at : null,
    allocations: [],
  }));
}

/** The `group_balances` rows the database would hold for this group. */
export function balanceRows(group: TestGroup) {
  const { expenses, settlements } = snapshotsOf(group);
  return [...computeNetBalances(expenses, settlements)].flatMap(([currency, perMember]) =>
    [...perMember].map(([member_id, balance]) => ({
      group_id: group.id,
      member_id,
      currency,
      balance: balance.toString(),
      member: { profile_id: group.members.find((m) => m.id === member_id)?.profileId ?? null },
    })),
  );
}
