import { describe, expect, it, vi } from 'vitest';

import { CurrencyRate } from '@/components/CurrencyRate';
import { html } from './render';

describe('CurrencyRate', () => {
  it('omits the rate editor when both amounts use the group currency', () => {
    expect(
      html(
        <CurrencyRate
          groupCurrency="INR"
          currency="INR"
          amount={12500n}
          fx={null}
          onFxChange={vi.fn()}
        />,
      ),
    ).toBe('');
  });
  it('renders the foreign-currency rate editor when the pair differs', () => {
    const out = html(
      <CurrencyRate
        groupCurrency="INR"
        currency="USD"
        amount={1200n}
        fx={null}
        onFxChange={vi.fn()}
      />,
    );
    expect(out).not.toBe('');
  });
});
