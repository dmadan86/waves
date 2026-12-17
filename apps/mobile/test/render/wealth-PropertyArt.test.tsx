import { describe, expect, it } from 'vitest';
import { PropertyArt } from '@/components/wealth/PropertyArt';
import { html } from './render';

describe('PropertyArt', () => {
  it('renders the selected property illustration branch', () => {
    const house = html(<PropertyArt type="house" width={144} height={110} />);
    const shop = html(<PropertyArt type="shop" />);
    expect(house).not.toBe('');
    expect(shop).not.toBe('');
    expect(house).not.toBe(shop);
  });
});
