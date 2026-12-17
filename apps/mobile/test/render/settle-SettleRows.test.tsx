import { BalanceDirection } from '@waves/core';
import { describe, expect, it, vi } from 'vitest';
import { RatelessRow } from '@/components/settle/SettleRows';
import { html } from './render';

vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'viewer-1',
  useAuth: () => ({ profile: { id: 'viewer-1' }, session: null, isGuest: false }),
}));

describe('RatelessRow', () => {
  it('shows the debt context and the action to add an exchange rate', () => {
    const out = html(
      <RatelessRow
        name="Asha"
        ghost={false}
        amount={1250n}
        currency="USD"
        direction={BalanceDirection.OwedToYou}
        locale="en-US"
        noRate="Exchange rate needed"
        addRateLabel="Add rate"
        onAddRate={() => {}}
        position="only"
      />,
    );
    expect(out).toContain('Asha');
    expect(out).toContain('Exchange rate needed');
    expect(out).toContain('Add rate');
  });
});
