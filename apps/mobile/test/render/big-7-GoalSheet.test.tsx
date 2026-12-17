import { describe, expect, it, vi } from 'vitest';
import { GoalSheet } from '@/components/forecast/GoalSheet';
import { html } from './render';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/components/wealth/parts', () => ({
  useWealthMoney: () => (amount: bigint) => String(amount),
}));

describe('GoalSheet', () => {
  it('shows the new goal form and suggested goals', () => {
    const out = html(
      <GoalSheet
        visible
        goal={null}
        currency="USD"
        today="2026-12-17"
        onSave={() => {}}
        onClose={() => {}}
      />,
    );
    expect(out).toContain('<input');
    expect(out).toContain('Add goal');
  });
});
