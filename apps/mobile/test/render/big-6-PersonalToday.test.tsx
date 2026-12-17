import { describe, expect, it, vi } from 'vitest';
import { UncategorizedNeedRow } from '@/components/personal/PersonalToday';
import { text } from './render';

vi.mock('@/components/wealth/parts', () => ({ useWealthMoney: () => () => '$12' }));

describe('PersonalToday needs', () => {
  it('shows the uncategorized transaction note and amount', () => {
    const out = text(
      <UncategorizedNeedRow
        txns={[{ id: 'tx1', note: 'Market', amount: 1200n, currency: 'USD' } as never]}
        onPick={() => {}}
      />,
    );
    expect(out).toContain('Market');
    expect(out).toContain('$12');
  });
});
