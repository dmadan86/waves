import { describe, expect, it } from 'vitest';
import { recurringOccurrenceId, type PersonalRecurring, type PersonalTxn } from '@waves/core';

import { parsePayLink, resolvePayLink } from '../src/lib/billPayLink';
import {
  billsOfMonth,
  billStatus,
  dayStatus,
  isOneOff,
  summarizeBills,
} from '../src/lib/billsMonth';

const rule = (id: string, over: Partial<PersonalRecurring> = {}): PersonalRecurring => ({
  id,
  txnKind: 'expense',
  amount: 124000n,
  currency: 'INR',
  category: null,
  note: id,
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-10-05',
  nextDate: '2026-12-05',
  endDate: null,
  autoPost: false,
  active: true,
  ...over,
});

const paidTxn = (r: PersonalRecurring, date: string, amount = r.amount): PersonalTxn =>
  ({
    id: recurringOccurrenceId(r.id, date),
    kind: 'expense',
    amount,
    currency: r.currency,
    category: null,
    note: null,
    date,
    loanId: null,
    recurringId: r.id,
  }) as PersonalTxn;

describe('billsOfMonth', () => {
  it('counts paid and open occurrences with a status each', () => {
    const power = rule('power', { nextDate: '2027-01-05', anchorDate: '2026-12-05' });
    const water = rule('water', { nextDate: '2026-12-05', anchorDate: '2026-12-05' });
    const wifi = rule('wifi', { nextDate: '2026-12-26', anchorDate: '2026-12-26' });
    const items = billsOfMonth(
      [power, water, wifi],
      [paidTxn(power, '2026-12-05')],
      '2026-12',
      '2026-12-23',
    );
    // power: posted on the 5th, next is January; water 5th unpaid; wifi 26th.
    expect(items.map((i) => [i.rule.id, i.date, i.status])).toEqual([
      ['power', '2026-12-05', 'paid'],
      ['water', '2026-12-05', 'overdue'],
      ['wifi', '2026-12-26', 'soon'],
    ]);
    const s = summarizeBills(items, 'INR');
    expect(s).toMatchObject({ paid: 1, total: 3, paidAmount: 124000n, totalAmount: 372000n });
  });

  it('shows what was actually paid, not the rule amount', () => {
    const r = rule('power', { nextDate: '2027-01-05' });
    const [item] = billsOfMonth([r], [paidTxn(r, '2026-12-05', 99900n)], '2026-12', '2026-12-23');
    expect(item).toMatchObject({ status: 'paid', amount: 99900n });
  });

  it('skips occurrences the rule moved past without posting, and non-bills', () => {
    const r = rule('old', { nextDate: '2027-01-05' });
    expect(billsOfMonth([r], [], '2026-12', '2026-12-23')).toEqual([]);
    const income = rule('pay', { txnKind: 'income', nextDate: '2026-12-25' });
    const rent = rule('rent', { tenancyId: 't', nextDate: '2026-12-25' });
    const paused = rule('p', { active: false, nextDate: '2026-12-25' });
    const fund = rule('f', { category: 'inv.bigbills', nextDate: '2026-12-25' });
    expect(billsOfMonth([income, rent, paused, fund], [], '2026-12', '2026-12-23')).toEqual([]);
  });

  it('carries one overdue bill from an earlier month into the current month only', () => {
    const r = rule('late', { nextDate: '2026-11-28', anchorDate: '2026-11-28' });
    expect(billsOfMonth([r], [], '2026-12', '2026-12-23').map((i) => i.date)).toContain(
      '2026-11-28',
    );
    expect(billsOfMonth([r], [], '2027-01', '2026-12-23').map((i) => i.date)).not.toContain(
      '2026-11-28',
    );
  });

  it('stops at the end date', () => {
    const r = rule('once', {
      nextDate: '2026-12-10',
      anchorDate: '2026-12-10',
      endDate: '2026-12-10',
    });
    expect(billsOfMonth([r], [], '2027-01', '2026-12-23')).toEqual([]);
    expect(isOneOff(r)).toBe(true);
    expect(isOneOff(rule('m'))).toBe(false);
  });

  it('does not add up other currencies', () => {
    const usd = rule('usd', { currency: 'USD', nextDate: '2026-12-25', anchorDate: '2026-12-25' });
    const inr = rule('inr', { nextDate: '2026-12-25', anchorDate: '2026-12-25' });
    const s = summarizeBills(billsOfMonth([usd, inr], [], '2026-12', '2026-12-23'), 'INR');
    expect(s).toMatchObject({ total: 2, totalAmount: 124000n });
  });
});

describe('statuses', () => {
  it('orders paid, overdue, soon, upcoming', () => {
    expect(billStatus(true, -5)).toBe('paid');
    expect(billStatus(false, -1)).toBe('overdue');
    expect(billStatus(false, 0)).toBe('soon');
    expect(billStatus(false, 3)).toBe('soon');
    expect(billStatus(false, 4)).toBe('upcoming');
  });
  it('marks a day with its most urgent status', () => {
    const mk = (status: 'paid' | 'overdue' | 'soon') => ({ status }) as never;
    expect(dayStatus([mk('paid'), mk('soon')])).toBe('soon');
    expect(dayStatus([mk('paid'), mk('overdue'), mk('soon')])).toBe('overdue');
    expect(dayStatus([])).toBeNull();
  });
});

describe('parsePayLink', () => {
  it('accepts http(s) and upi links', () => {
    expect(parsePayLink(' https://biller.example/pay?id=1 ', 'USD')).toBe(
      'https://biller.example/pay?id=1',
    );
    expect(parsePayLink('http://biller.example', 'GBP')).toBe('http://biller.example');
    expect(parsePayLink('upi://pay?pa=a@b&pn=A', 'INR')).toBe('upi://pay?pa=a@b&pn=A');
  });
  it('rejects every other scheme and junk', () => {
    for (const bad of [
      'javascript:alert(1)',
      'tel:+911234567890',
      'data:text/html,hi',
      'file:///etc/passwd',
      'intent://x#Intent;end',
      'ftp://x.example',
      'https://',
      'upi://collect?pa=a@b',
      'upi://pay?pn=NoAddress',
      'biller.example',
      'two words',
      '',
    ])
      expect(parsePayLink(bad, 'INR'), bad).toBeNull();
  });
  it('turns a bare UPI ID into a link, for INR only', () => {
    expect(parsePayLink('ravi@okbank', 'INR')).toBe('upi://pay?pa=ravi%40okbank&cu=INR');
    expect(parsePayLink('ravi@okbank', 'USD')).toBeNull();
  });
});

describe('resolvePayLink', () => {
  it('adds the amount to a UPI link without one', () => {
    expect(resolvePayLink('upi://pay?pa=a%40b&cu=INR', 124050n, 'INR')).toBe(
      'upi://pay?pa=a%40b&cu=INR&am=1240.50',
    );
    expect(resolvePayLink('upi://pay?pa=a@b&am=5', 124050n, 'INR')).toBe('upi://pay?pa=a@b&am=5');
  });
  it('opens web links as saved', () => {
    expect(resolvePayLink('https://x.example/pay', 100n, 'USD')).toBe('https://x.example/pay');
  });
});
