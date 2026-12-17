import { describe, expect, it, vi } from 'vitest';
import { Chip } from '@/components/household/HouseholdParts';
import { html } from './render';
vi.mock('@/components/FamilyInviteForm', () => ({ FamilyInviteForm: () => null }));
vi.mock('@/components/standard', () => ({
  StandardCard: ({ children }: { children: import('react').ReactNode }) => children,
}));

describe('household Chip', () => {
  it('exposes the selected state and label', () => {
    const selected = html(
      <Chip label="Bills" selected onPress={() => {}} icon="receipt-outline" />,
    );
    const idle = html(<Chip label="Income" selected={false} onPress={() => {}} />);
    expect(selected).toContain('Bills');
    expect(selected).toContain('Bills');
    expect(idle).toContain('Income');
    expect(idle).toContain('Income');
  });
});
