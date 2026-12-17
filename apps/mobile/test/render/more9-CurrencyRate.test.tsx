import { describe, expect, it, vi } from 'vitest';
import { CurrencyRate } from '@/components/CurrencyRate';
import { html } from './render';

describe('CurrencyRate rate states', () => {
  it('keeps same-currency bills quiet and shows a foreign pair with no amount', () => {
    expect(
      html(
        <CurrencyRate
          groupCurrency="USD"
          currency="USD"
          amount={900n}
          fx={null}
          onFxChange={vi.fn()}
        />,
      ),
    ).toBe('');
    expect(
      html(
        <CurrencyRate
          groupCurrency="EUR"
          currency="USD"
          amount={0n}
          fx={null}
          onFxChange={vi.fn()}
        />,
      ),
    ).not.toBe('');
  });
  it('accepts a pinned trip rate as an input variant', () => {
    expect(
      html(
        <CurrencyRate
          groupCurrency="EUR"
          currency="USD"
          amount={1000n}
          fx={null}
          tripRate={{ from: 'USD', to: 'EUR', num: 9n, den: 10n } as never}
          onFxChange={vi.fn()}
        />,
      ),
    ).not.toBe('');
  });
});
