import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SettlesInRow, TripRatesCard, useGroupTripRateStore } from '@/components/TripRates';
import type { TripRateStore } from '@/components/TripRates';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const fetchFxRate = vi.fn();
vi.mock('@/data/api', () => ({ fetchFxRate: (...a: unknown[]) => fetchFxRate(...a) }));
vi.mock('@/data/hooks', () => ({
  useGroupFxRates: () => ({ data: [] }),
  useSetGroupFxRate: () => ({ isPending: false, mutateAsync: async () => undefined }),
}));

const rows = [
  { from: 'EUR', num: 9125n, den: 100n, source: 'exchangerate-api' },
  { from: 'JPY', num: 55n, den: 100n, source: 'manual' },
];
const makeStore = (over: Partial<TripRateStore> = {}): TripRateStore => ({
  rows,
  pending: false,
  set: vi.fn(async () => undefined),
  ...over,
});

describe('TripRates', () => {
  beforeEach(() => {
    H.reset();
    fetchFxRate.mockReset();
    fetchFxRate.mockResolvedValue({
      num: '9125',
      den: '100',
      from: 'EUR',
      to: 'INR',
      ts: '2026-12-01T00:00:00Z',
      source: 'exchangerate-api',
    });
  });

  it('opens the settles-in picker and picks a currency', async () => {
    const onChange = vi.fn();
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    expect(text(<SettlesInRow currency="INR" locked={false} tile onChange={onChange} />)).toContain(
      'INR',
    );
    text(<SettlesInRow currency="XYZ" locked={false} onChange={onChange} />);
    await H.fire();
    expect(onChange).toHaveBeenCalled();
  });

  it('lists rates as cards and rows and fires their edit, menu and add actions', async () => {
    const store = makeStore();
    expect(
      text(<TripRatesCard store={store} groupCurrency="INR" canEdit cards embedded />),
    ).toContain('EUR');
    expect(text(<TripRatesCard store={store} groupCurrency="INR" canEdit />)).toContain('JPY');
    expect(text(<TripRatesCard store={store} groupCurrency="INR" canEdit bare />)).toContain('JPY');
    text(
      <TripRatesCard store={makeStore({ rows: [] })} groupCurrency="INR" canEdit={false} cards />,
    );
    text(<TripRatesCard store={makeStore({ rows: [] })} groupCurrency="INR" canEdit embedded />);
    await H.fire();
  });

  it('shows the info and the per-currency menu, and removes from it', async () => {
    const store = makeStore();
    H.stateRules.push((init) => (init === null ? 'EUR' : init === false ? true : H.NONE));
    const out = text(<TripRatesCard store={store} groupCurrency="INR" canEdit cards embedded />);
    expect(out.length).toBeGreaterThan(0);
    text(<TripRatesCard store={store} groupCurrency="INR" canEdit />);
    await H.fire();
    expect(store.set).toHaveBeenCalled();
  });

  it('saves an edited rate with its number', async () => {
    const store = makeStore();
    // Only the second `useState(null)` (editing); the first is the EUR menu and
    // the sheet's own `error` is a later one. Seeding those too would fire the
    // menu's and the sheet's Remove, which also write EUR.
    let nulls = 0;
    H.stateRules.push((init) => (init === null && nulls++ === 1 ? 'EUR' : H.NONE));
    text(<TripRatesCard store={store} groupCurrency="INR" canEdit embedded />);
    const save = STRINGS_BY_LANGUAGE.en.common.save;
    expect(await H.fire(new RegExp(`^${save}$`))).toBeGreaterThan(0);
    expect(store.set).toHaveBeenCalledTimes(1);
    expect(store.set).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'EUR', num: 9125n, den: 100n }),
    );
  });

  it('edits an existing rate: swap, type, fetch, remove and save', async () => {
    const store = makeStore();
    H.stateRules.push((init) => (init === null ? 'EUR' : H.NONE));
    text(<TripRatesCard store={store} groupCurrency="INR" canEdit embedded />);
    await H.fire();
    // The removals write EUR with no rate.
    expect(store.set).toHaveBeenCalledWith({ from: 'EUR', num: null, den: null });
    // A failing fetch and a failing write take their error paths.
    H.reset();
    fetchFxRate.mockRejectedValue(new Error('down'));
    const failing = makeStore({ set: vi.fn(async () => Promise.reject(new Error('no'))) });
    H.stateRules.push((init) => (init === null ? 'JPY' : H.NONE));
    text(<TripRatesCard store={failing} groupCurrency="INR" canEdit embedded />);
    await H.fire();
  });

  it('picks the currency for a new rate, then fetches today’s rate for it', async () => {
    const store = makeStore();
    H.stateRules.push((init) => (init === null ? '' : H.NONE));
    text(<TripRatesCard store={store} groupCurrency="INR" canEdit embedded />);
    await H.fire();
    expect(fetchFxRate).toHaveBeenCalled();
    // The rate sheet for a new rate once a currency is chosen.
    H.reset();
    let calls = 0;
    H.stateRules.push((init) => {
      if (init === null && calls++ === 1) return '';
      return H.NONE;
    });
    text(<TripRatesCard store={store} groupCurrency="INR" canEdit embedded />);
    await H.fire(undefined, { text: 'abc' });
  });

  it('wraps the group rates in a store', () => {
    function Probe() {
      const s = useGroupTripRateStore('g1');
      return <>{String(s.pending)}</>;
    }
    expect(text(<Probe />)).toContain('false');
  });
});
