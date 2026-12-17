import { describe, expect, it, vi } from 'vitest';

import { occurrenceIds } from '../src/data/groupRecurring';

const digest = vi.hoisted(() =>
  vi.fn(async (_alg: string, seed: string) =>
    seed.includes('expense')
      ? '11111111111111111111111111111111'
      : '22222222222222222222222222222222',
  ),
);
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { MD5: 'MD5' },
  digestStringAsync: digest,
}));
vi.mock('react-native', () => ({
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
}));
vi.mock('@tanstack/react-query', () => ({ useMutation: vi.fn() }));
vi.mock('@/data/personal', () => ({ todayIso: () => '2026-12-17' }));
vi.mock('@/data/types', () => ({ isViewer: () => false }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({}) }));
vi.mock('@/lib/backend', () => ({ authedRpc: vi.fn() }));
vi.mock('@/i18n', () => ({ fill: (v: string) => v, useStrings: () => ({ t: {} }) }));
vi.mock('@/data/serialiseExpense', () => ({ serialiseExpense: (v: unknown) => v }));
vi.mock('@/lib/householdBills', () => ({
  groupBillsForPayer: vi.fn(),
  createReplanner: (f: () => unknown) => f,
  hexToUuid: (hex: string) => hex,
  occurrenceSeed: (kind: string, rule: string, date: string) => `${kind}:${rule}:${date}`,
}));
vi.mock('@/lib/householdBillReminders', () => ({ syncBillReminders: vi.fn() }));
vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));
vi.mock('@/sync', () => ({ syncEngine: {}, useSync: () => ({}) }));

describe('recurring occurrence identity', () => {
  it('derives stable separate ids for a rule occurrence and its mutation', async () => {
    await expect(occurrenceIds('rule-1', '2026-12-17')).resolves.toEqual({
      expenseId: '11111111111111111111111111111111',
      mutationId: '22222222222222222222222222222222',
    });
    expect(digest).toHaveBeenNthCalledWith(1, 'MD5', 'expense:rule-1:2026-12-17');
    expect(digest).toHaveBeenNthCalledWith(2, 'MD5', 'mutation:rule-1:2026-12-17');
  });
});
