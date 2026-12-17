import { describe, expect, it, vi } from 'vitest';

import { TripRatesCard } from '@/components/TripRates';
import { text } from './render';

describe('TripRatesCard', () => {
  it('explains when an editable trip has no pinned currencies yet', () => {
    const out = text(
      <TripRatesCard
        store={{ rows: [], pending: false, set: vi.fn() }}
        groupCurrency="INR"
        canEdit
      />,
    );
    expect(out).toMatch(/rate|currency/i);
  });
});
