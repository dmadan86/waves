import { describe, expect, it, vi } from 'vitest';
import { SwitcherBenefitsCard } from '@/components/personal/SwitcherBenefits';
import { text } from './render';

vi.mock('@/sync', () => ({ useSync: () => ({ status: 'online' }) }));
vi.mock('@/lib/switcherBonus', () => ({ switcherBonusSettled: async () => true }));

describe('SwitcherBenefitsCard', () => {
  it('shows the import benefits for a signed-in owner', () => {
    const out = text(<SwitcherBenefitsCard ownerId="owner-1" isGuest={false} />);
    expect(out).toContain('Ask');
    expect(out).toContain('Budgets');
  });
});
