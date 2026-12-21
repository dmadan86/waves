import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VendorsBody } from '@/components/VendorsBody';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);

const s = vi.hoisted(() => ({ candidates: [] as unknown[], pushes: [] as unknown[] }));

vi.mock('@/lib/vendorCandidates', () => ({ vendorCandidates: () => s.candidates }));
vi.mock('@/lib/navigation', () => ({ router: { push: (p: unknown) => s.pushes.push(p) } }));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'me',
  useAuth: () => ({ session: null, profile: null }),
}));
vi.mock('@/data/blocked', () => ({
  useBlockedUsers: () => ({ blockedIds: new Set(), isBlocked: () => false }),
}));
vi.mock('@/data/hooks', () => ({
  memberLookup: () =>
    new Map([['m1', { id: 'm1', display_name: 'Asha', profile_id: 'p1', left_at: null }]]),
  useGroup: () => ({
    group: { data: { event_template: 'wedding' } },
    everyone: { data: [] },
    expenses: { rows: [] },
  }),
}));

const cand = (over: Record<string, unknown>) => ({
  expenseId: 'e1',
  description: 'Florist',
  fallbackName: null,
  currency: 'INR',
  amountMinor: 50000n,
  isDeposit: true,
  balanceDueMinor: 100000n,
  balanceDueDate: '2026-12-25',
  subEventId: 'mehndi',
  payerMemberId: 'm1',
  expenseDate: '2026-12-01',
  ...over,
});

describe('VendorsBody', () => {
  beforeEach(() => {
    H.reset();
    s.candidates = [];
    s.pushes = [];
  });

  it('invites adding the first vendor when there are no deposits', async () => {
    const out = text(<VendorsBody groupId="g1" today="2026-12-21" />);
    expect(out.length).toBeGreaterThan(0);
    await H.fire();
    expect(s.pushes.length).toBeGreaterThan(0);
  });

  it('lists vendors with due, overdue and paid-off entries and pays a balance', async () => {
    s.candidates = [
      cand({}),
      cand({ expenseId: 'e2', description: 'Caterer', balanceDueDate: '2026-12-01' }),
      cand({ expenseId: 'e3', description: '', balanceDueMinor: 0n, balanceDueDate: null }),
      cand({
        expenseId: 'e4',
        description: 'Band',
        balanceDueDate: null,
        subEventId: null,
        payerMemberId: null,
      }),
      cand({ expenseId: 'e5', description: 'Lights', balanceDueDate: '2026-12-23' }),
    ];
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    const out = text(<VendorsBody groupId="g1" today="2026-12-21" />);
    expect(out).toContain('Florist');
    expect(out).toContain('Caterer');
    // Pay balance alone: a blanket fire also presses every row's detail link.
    const payFor = STRINGS_BY_LANGUAGE.en.eventOrganizer.payBalanceFor;
    expect(await H.fire(payFor.replace('{vendor}', 'Caterer'))).toBeGreaterThan(0);
    expect(s.pushes).toEqual([
      {
        pathname: '/group/g1/add-expense',
        params: expect.objectContaining({
          description: 'Caterer',
          amount: '100000',
          currency: 'INR',
          settlesExpenseId: 'e2',
        }),
      },
    ]);
    s.pushes = [];
    await H.fire();
    expect(s.pushes).toContainEqual('/group/g1/expense/e1');
  });

  it('says so when a filter leaves nothing', () => {
    s.candidates = [cand({ balanceDueMinor: 0n, balanceDueDate: null })];
    expect(
      text(<VendorsBody groupId="g1" today="2026-12-21" initialFilter="overdue" />),
    ).not.toContain('Florist');
  });
});
