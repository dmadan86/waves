import { describe, expect, it, vi } from 'vitest';
import { DetailsCard } from '@/components/wealth/RentalExtras';
import { text } from './render';

vi.mock('@/data/personalWealth', () => ({ useWealthWrites: () => ({}) }));
vi.mock('@/lib/attempt', () => ({ useAttempt: () => async (fn: () => unknown) => fn() }));
vi.mock('@/lib/amountsHidden', () => ({ usePersonalAmountsHidden: () => ({ hidden: false }) }));
vi.mock('@/components/wealth/parts', () => ({
  useWealthMoney: () => () => '$1',
  RenameSheet: () => null,
}));

describe('Rental DetailsCard', () => {
  it('renders populated rental details and read-only values', () => {
    const out = text(
      <DetailsCard
        prop={{ address: '18 Lake Road', note: 'Renew in June', customFields: [] } as never}
        tenancy={null}
        readOnly
      />,
    );
    expect(out).toContain('18 Lake Road');
    expect(out).toContain('Renew in June');
  });
});
