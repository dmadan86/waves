import { describe, expect, it } from 'vitest';
import { BalanceSide } from '@/components/home/BalanceSide';
import { text } from './render';

describe('BalanceSide', () => {
  it('renders a visible label and masks hidden amounts', () => {
    const out = text(
      <BalanceSide
        icon="arrow-up"
        color="#090"
        amount={12345n}
        label="You lent"
        detail="Across 2 groups"
        currency="INR"
        locale="en-IN"
        hidden
        loading={false}
      />,
    );
    expect(out).toContain('You lent');
    expect(out).toContain('••••••');
    expect(out).toContain('Across 2 groups');
  });
});
