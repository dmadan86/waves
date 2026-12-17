import { describe, expect, it } from 'vitest';
import { actionFor } from '@/components/home/MoneyCalendar';
import type { DueItem } from '@/lib/moneyCalendar';

const due = (patch: Partial<DueItem> = {}): DueItem => ({
  key: 'bill-1',
  sourceId: 'rule-1',
  kind: 'bill',
  title: 'Electricity',
  sub: '',
  date: '2026-12-17',
  amount: 4500n,
  currency: 'USD',
  income: false,
  autoPay: false,
  inDays: 0,
  href: '/bill',
  ...patch,
});

describe('MoneyCalendar action selection', () => {
  it('offers distinct actions for income, renewals and automatic payments', () => {
    expect(actionFor(due({ income: true }))).toBe('remind');
    expect(actionFor(due({ kind: 'renewal' }))).toBe('renew');
    expect(actionFor(due({ autoPay: true }))).toBe('markPaid');
  });
});
