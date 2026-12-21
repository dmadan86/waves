// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toFxRecord, rateFromDecimal, type FxRecord } from '@waves/core';

import { CurrencyRate, parseMinor } from '@/components/CurrencyRate';
import { activeStrings } from '@/i18n';
import { StaleFxRateError } from '@/lib/fxStale';
import { cleanup, find, flush, mount, press, type } from './covA-dom';

const api = vi.hoisted(() => ({ fetchFxRate: vi.fn() }));
vi.mock('@/data/api', () => ({ fetchFxRate: (...a: unknown[]) => api.fetchFxRate(...a) }));

const t = activeStrings();

const rec = (decimal: string, source = 'ecb', ts = new Date().toISOString()): FxRecord =>
  toFxRecord(rateFromDecimal(decimal, 'USD', 'INR', { ts, source }));

beforeEach(() => {
  api.fetchFxRate.mockReset();
});
afterEach(cleanup);

const getRateLabel = t.fx.sheetGetRate.replace('{from}', 'USD').replace('{to}', 'INR');

describe('parseMinor', () => {
  it('reads plain amounts into minor units and refuses junk', () => {
    expect(parseMinor('1,234.5', 'INR')).toBe(123450n);
    expect(parseMinor('12', 'JPY')).toBe(12n);
    expect(() => parseMinor('1.234', 'INR')).toThrow();
    expect(() => parseMinor('abc', 'INR')).toThrow();
    expect(parseMinor('1.230', 'INR')).toBe(123n);
  });
});

describe('CurrencyRate', () => {
  it('opens the sheet, fetches today, and reports the record', async () => {
    const onFxChange = vi.fn();
    const onFetched = vi.fn();
    const record = rec('83.5');
    api.fetchFxRate.mockResolvedValue(record);
    const m = await mount(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={null}
        onFxChange={onFxChange}
        onFetched={onFetched}
      />,
    );
    expect(m.text()).toContain(t.fx.rateNotSet);
    await press(t.fx.rateNotSet);
    expect(m.text()).toContain(t.fx.sheetTitle);
    await press(getRateLabel);
    await flush(5);
    expect(api.fetchFxRate).toHaveBeenCalledWith('USD', 'INR', undefined);
    expect(onFxChange).toHaveBeenCalledWith(record);
    expect(onFetched).toHaveBeenCalledWith(record, null);
    await press(t.common.done);
  });

  it('shows the converted amount, the live panel and refreshes', async () => {
    const onFxChange = vi.fn();
    const fx = rec('80');
    api.fetchFxRate.mockResolvedValue(rec('81'));
    const sheet = { visible: true, onClose: vi.fn() };
    const m = await mount(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={fx}
        onFxChange={onFxChange}
        sheet={sheet}
      />,
    );
    expect(m.text()).toContain(t.fx.sheetTitle);
    await press(t.fx.sheetRefresh);
    await flush(5);
    expect(onFxChange).toHaveBeenCalled();
    // Preview: type in the "from" box and the "to" box.
    const fromLabel = t.fx.sheetAmountIn.replace('{currency}', 'USD');
    const toLabel = t.fx.sheetAmountIn.replace('{currency}', 'INR');
    await type(fromLabel, '20');
    await type(toLabel, '160');
    await type(toLabel, 'abc');
    await type(fromLabel, 'x');
    await press(t.common.done);
    expect(sheet.onClose).toHaveBeenCalled();
  });

  it('takes a typed rate and rejects a bad one', async () => {
    const onFxChange = vi.fn();
    const m = await mount(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={null}
        onFxChange={onFxChange}
        sheet={{ visible: true, onClose: vi.fn() }}
      />,
    );
    await press(t.extras.iKnowTheRate);
    const label = t.misc.fxRateFromTo.replace('{from}', 'USD').replace('{to}', 'INR');
    await type(label, '82.5');
    expect(onFxChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: 'USD', to: 'INR' }),
    );
    await type(label, 'oops');
    expect(onFxChange).toHaveBeenLastCalledWith(null);
    expect(m.text()).toContain(t.misc.notARate);
    await type(label, '');
    expect(onFxChange).toHaveBeenLastCalledWith(null);
  });

  it('works out the rate from what the bank charged', async () => {
    const onFxChange = vi.fn();
    const m = await mount(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={null}
        onFxChange={onFxChange}
        sheet={{ visible: true, onClose: vi.fn() }}
      />,
    );
    await press(t.misc.whatIWasCharged);
    expect(m.text()).toContain(t.misc.bankRateNote);
    const toLabel = t.fx.sheetAmountIn.replace('{currency}', 'INR');
    await type(toLabel, '850');
    expect(onFxChange).toHaveBeenLastCalledWith(expect.objectContaining({ from: 'USD' }));
    await type(toLabel, 'nope');
    expect(onFxChange).toHaveBeenLastCalledWith(null);
    expect(m.text()).toContain(t.misc.notAnAmount);
    await type(toLabel, '');
    expect(onFxChange).toHaveBeenLastCalledWith(null);
    await type(toLabel, '900');
    // A new amount re-derives the rate from the same charge.
    onFxChange.mockClear();
    await m.rerender(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={2000n}
        fx={null}
        onFxChange={onFxChange}
        sheet={{ visible: true, onClose: vi.fn() }}
      />,
    );
    // ₹900 (90000 paise) for $20.00 (2000 cents) is 45 INR per USD.
    expect(onFxChange).toHaveBeenCalledTimes(1);
    const fx = onFxChange.mock.calls[0]![0] as {
      num: string;
      den: string;
      from: string;
      to: string;
    };
    expect(fx).toMatchObject({ from: 'USD', to: 'INR' });
    expect(Number(fx.num) / Number(fx.den)).toBe(45);
  });

  it('auto-fetches for the expense date and offers a retry on failure', async () => {
    const onFxChange = vi.fn();
    api.fetchFxRate.mockRejectedValueOnce(new Error('network'));
    const m = await mount(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={null}
        onFxChange={onFxChange}
        autoFetch
        expenseDate="2026-01-05"
      />,
    );
    await flush(5);
    expect(api.fetchFxRate).toHaveBeenCalledWith('USD', 'INR', '2026-01-05');
    expect(m.text()).toContain(t.fx.retryRate);
    const record = rec('83');
    api.fetchFxRate.mockResolvedValue(record);
    await press(t.fx.retryRate);
    await flush(5);
    expect(onFxChange).toHaveBeenCalledWith(record);
  });

  it('offers a stale rate, uses it, or retries', async () => {
    const onFxChange = vi.fn();
    const stale = rec('79', 'ecb', '2026-01-01T00:00:00Z');
    api.fetchFxRate.mockRejectedValue(new StaleFxRateError(stale, '2026-01-01'));
    const m = await mount(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={null}
        onFxChange={onFxChange}
        autoFetch
      />,
    );
    await flush(5);
    expect(m.text()).toContain(t.fx.staleRateUse);
    await press(t.fx.retryRate);
    await flush(5);
    expect(api.fetchFxRate).toHaveBeenCalledTimes(2);
    await press(t.fx.staleRateUse);
    expect(onFxChange).toHaveBeenCalledWith(stale);
  });

  it('applies a pinned trip rate and labels it', async () => {
    const onFxChange = vi.fn();
    const trip = rateFromDecimal('84', 'USD', 'INR', { source: 'trip' });
    const m = await mount(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={null}
        tripRate={trip}
        onFxChange={onFxChange}
      />,
    );
    expect(onFxChange).toHaveBeenCalledWith(toFxRecord(trip));
    await m.rerender(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={toFxRecord(trip)}
        tripRate={trip}
        onFxChange={onFxChange}
      />,
    );
    expect(m.text()).toMatch(/840/);
    await press(/840/);
    expect(m.text()).toContain(t.fx.tierTrip);
  });

  it('labels a typed (manual) rate as yours and an old market rate by date', async () => {
    const manual = rec('85', 'manual');
    const m = await mount(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={manual}
        onFxChange={vi.fn()}
        sheet={{ visible: true, onClose: vi.fn() }}
      />,
    );
    expect(m.text()).toContain(t.fx.rateYours);
    await cleanup();
    const old = rec('85', 'ecb', '2025-01-01T00:00:00Z');
    const m2 = await mount(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={old}
        onFxChange={vi.fn()}
        sheet={{ visible: true, onClose: vi.fn() }}
      />,
    );
    expect(m2.text()).toContain(t.fx.sheetReliable);
  });

  it('resets typed text when the currency changes', async () => {
    const onFxChange = vi.fn();
    const m = await mount(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1000n}
        fx={null}
        onFxChange={onFxChange}
        sheet={{ visible: true, onClose: vi.fn() }}
      />,
    );
    await press(t.extras.iKnowTheRate);
    await type(0, '82');
    await m.rerender(
      <CurrencyRate
        groupCurrency="INR"
        currency="EUR"
        amount={1000n}
        fx={null}
        onFxChange={onFxChange}
        sheet={{ visible: true, onClose: vi.fn() }}
      />,
    );
    expect(
      find(t.misc.fxRateFromTo.replace('{from}', 'EUR').replace('{to}', 'INR')),
    ).not.toBeNull();
  });
});
