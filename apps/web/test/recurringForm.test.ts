import { describe, expect, it } from 'vitest';

import { Frequency } from '@waves/core';

import { money } from '../src/lib/money';

import {
  recurringCreatePayload,
  recurringFormEdit,
  recurringUpdatePatch,
  type RecurringFormState,
} from '../src/lib/recurringForm';

const form: RecurringFormState = {
  description: '  Rent  ',
  amount: 10001n,
  currency: 'INR',
  category: 'home',
  payerId: 'member-a',
  participantIds: ['member-a', 'member-b'],
  frequency: Frequency.Monthly,
  interval: 2,
  secondDay: 15,
  startDate: '2026-12-01',
  endDate: '',
};

describe('recurring form payloads', () => {
  it('keeps exact bigint minor units and delegates schedule construction to core', () => {
    const payload = recurringCreatePayload('rule-1', form);
    expect(payload.amount).toBe('10001');
    expect(payload.description).toBe('Rent');
    expect(payload.payers).toEqual([{ memberId: 'member-a', amount: '10001' }]);
    expect(
      payload.shares.map((line) => line.amount).reduce((a, b) => BigInt(a) + BigInt(b), 0n),
    ).toBe(10001n);
    expect(payload.cadence).toBe('monthly');
    expect(payload.interval).toBe(1);
    expect(payload.anchorDate).toBe('2026-12-01');
    expect(payload.endDate).toBeNull();
  });

  it('builds a validated edit state with an equal split among the selected people', () => {
    const edit = recurringFormEdit(form);
    expect(edit.template.splitParams).toEqual({ kind: 'equal' });
    expect(edit.template.participants).toEqual(['member-a', 'member-b']);
    expect(edit.template.payers).toEqual({ 'member-a': 10001n });
  });

  it('patches only fields that differ from the saved rule', () => {
    const rule = {
      id: 'rule-1',
      groupId: 'group-1',
      createdBy: 'member-a',
      description: 'Rent',
      category: 'home',
      currency: 'INR',
      amount: 10001n,
      splitParams: { kind: 'equal' as const },
      participants: ['member-a', 'member-b'],
      payers: { 'member-a': 10001n },
      notes: null,
      cadence: 'monthly' as const,
      interval: 1,
      secondDay: null,
      anchorDate: '2026-12-01',
      nextDate: '2026-12-01',
      endDate: null,
      status: 'active' as const,
      lastGeneratedOn: null,
    };
    expect(recurringUpdatePatch(rule, form)).toBeNull();
    expect(recurringUpdatePatch(rule, { ...form, description: 'Utilities' })?.description).toBe(
      'Utilities',
    );
  });
});

describe('exact split and money isolation', () => {
  it('carries exact amounts into the template', () => {
    const exact = { 'member-a': 6001n, 'member-b': 4000n };
    const edit = recurringFormEdit({ ...form, exact });
    expect(edit.template.splitParams).toEqual({ kind: 'exact', amounts: exact });
  });

  it('isolates money in right-to-left locales only', () => {
    expect(money(5000n, 'USD', 'ar')).toMatch(/^\u2066.*\u2069$/);
    expect(money(5000n, 'USD', 'en-IN')).not.toMatch(/\u2066/);
  });
});
