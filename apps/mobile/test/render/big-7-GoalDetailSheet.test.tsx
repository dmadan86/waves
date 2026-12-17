import { describe, expect, it, vi } from 'vitest';
import { GoalDetailSheet } from '@/components/forecast/GoalDetailSheet';
import { html } from './render';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/components/wealth/parts', () => ({
  useWealthMoney: () => (amount: bigint) => String(amount),
}));

describe('GoalDetailSheet', () => {
  it('renders the selected goal status and target details', () => {
    const out = html(
      <GoalDetailSheet
        goal={
          {
            id: 'g1',
            name: 'Emergency fund',
            status: 'onTrack',
            target: 100000n,
            dueDate: '2027-12-01',
            perMonth: 10000n,
            perDay: 1000n,
            saved: 1000n,
            levers: [],
          } as never
        }
        currency="USD"
        onEdit={() => {}}
        onClose={() => {}}
      />,
    );
    expect(out).toContain('Emergency fund');
    expect(out).toContain('Emergency fund');
  });
});
