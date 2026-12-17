import { describe, expect, it, vi } from 'vitest';

import { MissingRatesCard } from '@/components/MissingRates';
import { html } from './render';

const scenario = vi.hoisted(() => ({ rows: [] as any[] }));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({
    group: { data: { default_currency: 'INR' } },
    members: { data: [{ id: 'me', profile_id: 'me', left_at: null }] },
    expenses: { rows: scenario.rows },
  }),
  useGroupFxRates: () => ({ data: [] }),
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mutate: vi.fn() }) }));
vi.mock('@/lib/guestGuard', () => ({ useGuestGuard: () => ({ blockWrite: () => false }) }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));

describe('MissingRatesCard', () => {
  it('offers to add a missing conversion rate for an editable foreign bill', () => {
    scenario.rows = [
      {
        id: 'e1',
        deleted_at: null,
        currentVersion: {
          currency: 'USD',
          fx: null,
          split_type: 'equal',
          author_member_id: 'me',
          payers: [{ member_id: 'me' }],
        },
      },
    ];
    const out = html(<MissingRatesCard groupId="g1" />);
    expect(out).toMatch(/rate/i);
    expect(out).toContain('button');
  });

  it('stays hidden when the group has no bills that need rates', () => {
    scenario.rows = [];
    expect(html(<MissingRatesCard groupId="g1" />)).toBe('');
  });
});
