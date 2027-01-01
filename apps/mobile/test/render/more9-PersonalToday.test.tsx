import { describe, expect, it, vi } from 'vitest';
import {
  PersonalToday,
  UncategorizedNeedRow,
  RentNeedRow,
} from '@/components/personal/PersonalToday';
import { text } from './render';
vi.mock('@/components/wealth/parts', () => ({ useWealthMoney: () => () => '$12' }));
vi.mock('@/lib/forecast/enabled', () => ({ useForecastEnabled: () => false }));
vi.mock('@/data/personalWealth', () => ({
  usePersonalWealth: () => ({ properties: [], tenancies: [], investments: [] }),
}));
vi.mock('@/data/personal', () => ({
  usePersonalLedger: () => ({ txns: [], budgets: [], recurrings: [], loans: [] }),
  useUpsertPersonalRecord: () => vi.fn(),
}));
vi.mock('@/data/postRecurring', () => ({ usePostRecurring: () => ({ post: vi.fn() }) }));
vi.mock('@/lib/useAttempt', () => ({ useAttempt: () => async (fn: () => unknown) => fn() }));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'v1',
  useAuth: () => ({ profile: null }),
}));
vi.mock('@/data/goals', () => ({ useGoals: () => ({ loaded: true, goals: [] }) }));
vi.mock('@/lib/dismissed', () => ({
  useDismissed: () => ({ dismissed: false, dismiss: vi.fn() }),
}));
vi.mock('@/lib/useMonthVerdict', () => ({
  useMonthVerdict: () => ({ nudge: null, summary: null }),
}));
vi.mock('@/components/personal/VerdictCard', () => ({
  VerdictCard: () => null,
  VerdictNudge: () => null,
}));
vi.mock('@/components/calm/useRentActions', () => ({ useRentActions: () => ({}) }));
vi.mock('@/components/personal/PersonalHomeParts', async (load) => ({
  ...(await load<typeof import('@/components/personal/PersonalHomeParts')>()),
  usePersonalUpcoming: () => [],
}));
vi.mock('@/components/IncomeSource', () => ({ useSourceLabel: () => () => 'Other' }));

describe('PersonalToday scope and empty summary', () => {
  it('renders the personal and shared-space summary headings', () => {
    const personal = text(<PersonalToday today="2026-12-17" currency="USD" />);
    expect(personal).toContain('Nothing recorded yet');
    const scope = {
      txns: [],
      budgets: [],
      upcoming: [],
      monthlyIncome: 0n,
      paidTxns: [],
      payments: [],
      hasPayments: false,
      needs: 'All caught up',
      go: {
        entry: vi.fn(),
        add: vi.fn(),
        transactions: vi.fn(),
        reports: vi.fn(),
        calendar: vi.fn(),
        budgets: vi.fn(),
      },
    } as never;
    expect(text(<PersonalToday today="2026-12-17" currency="USD" scope={scope} bare />)).toContain(
      'Nothing recorded yet',
    );
  });
  it('renders the populated uncategorized and rent needs rows', () => {
    expect(
      text(
        <UncategorizedNeedRow
          txns={[{ id: 't1', note: 'Market', amount: 1200n, currency: 'USD' } as never]}
          onPick={() => {}}
        />,
      ),
    ).toContain('Market');
    expect(
      text(
        <RentNeedRow
          item={
            { unit: 'Flat 2', tenant: 'Asha', amount: 50000n, currency: 'USD', inDays: -2 } as never
          }
          actions={{ remind: () => {}, markReceived: () => {} } as never}
        />,
      ),
    ).toMatch(/Flat 2|Asha/);
  });
});
