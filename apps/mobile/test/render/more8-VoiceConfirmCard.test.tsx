import { describe, expect, it, vi } from 'vitest';

import { VoiceConfirmCard } from '@/components/VoiceConfirmCard';
import { html } from './render';

vi.mock('@/data/hooks', () => ({ useExpenseGroups: () => ({ data: [] }) }));
vi.mock('@/components/Category', async () => {
  const actual =
    await vi.importActual<typeof import('@/components/Category')>('@/components/Category');
  return { ...actual, useLabelledCategoryCatalog: () => ({ visible: [] }) };
});

const action = {
  type: 'add_personal' as const,
  description: 'Coffee',
  amountMinor: '450',
  currency: 'INR',
  category: 'food',
  date: '2026-12-16',
};

describe('VoiceConfirmCard', () => {
  it('shows the personal expense proposal and editable amount', () => {
    const out = html(
      <VoiceConfirmCard
        action={action}
        local={{ groups: [] }}
        transcript="Coffee 450"
        busy={false}
        failed={false}
        onGroupChange={() => {}}
        onAdd={() => {}}
      />,
    );
    expect(out).toContain('Coffee');
    expect(out).toContain('aria-label="Amount"');
    expect(out).toContain('Just for you');
  });

  it('shows an inline problem when the proposed amount cannot be used', () => {
    const out = html(
      <VoiceConfirmCard
        action={{ ...action, amountMinor: '0' }}
        local={{ groups: [] }}
        transcript="Coffee"
        busy={false}
        failed={false}
        onGroupChange={() => {}}
        onAdd={() => {}}
      />,
    );
    expect(out).toMatch(/amount/i);
  });

  it('shows the named group destination for a shared proposal', () => {
    const shared = {
      type: 'add_expense' as const,
      groupId: 'g1',
      description: 'Dinner',
      amountMinor: '2400',
      currency: 'INR',
      paidByMemberId: 'me',
      split: { mode: 'equal' as const, shares: [{ memberId: 'me' }] },
    };
    const local = {
      groups: [
        {
          id: 'g1',
          name: 'Flatmates',
          currency: 'INR',
          members: [{ id: 'me', name: 'Asha', isViewer: true }],
        },
      ],
    };
    const out = html(
      <VoiceConfirmCard
        action={shared}
        local={local}
        transcript="Dinner 2400"
        busy={false}
        failed={false}
        onGroupChange={() => {}}
        onAdd={() => {}}
      />,
    );
    expect(out).toContain('Dinner');
    expect(out).toContain('Flatmates');
  });
});
