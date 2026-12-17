import { describe, expect, it } from 'vitest';
import { SettlesInRow, TripRatesCard } from '@/components/TripRates';
import type { TripRateStore } from '@/components/TripRates';
import { text } from './render';

const store: TripRateStore = { rows: [], pending: false, set: async () => {} };
const populated: TripRateStore = {
  rows: [{ from: 'EUR', num: 11n, den: 10n, source: 'manual' }],
  pending: false,
  set: async () => {},
};
describe('TripRates display variants', () => {
  it('renders locked and editable settlement currency rows', () => {
    expect(text(<SettlesInRow currency="USD" locked onChange={() => {}} />)).toContain('USD');
    expect(text(<SettlesInRow currency="INR" locked={false} tile onChange={() => {}} />)).toContain(
      'INR',
    );
  });
  it('explains empty rates to editors and read-only members', () => {
    expect(text(<TripRatesCard store={store} groupCurrency="USD" canEdit embedded />)).toMatch(
      /rate|currency/i,
    );
    expect(text(<TripRatesCard store={store} groupCurrency="USD" canEdit={false} cards />)).toMatch(
      /rate|currency/i,
    );
    expect(
      text(<TripRatesCard store={populated} groupCurrency="USD" canEdit cards embedded />),
    ).toContain('EUR');
    expect(text(<TripRatesCard store={populated} groupCurrency="USD" canEdit={false} />)).toContain(
      'EUR',
    );
  });
});
