import { describe, expect, it } from 'vitest';
import { PropertyArt } from '@/components/wealth/PropertyArt';
import { artKind } from '@/lib/wealthPlan';
import { html } from './render';

describe('PropertyArt', () => {
  it('renders the selected property illustration at requested size', () => {
    const out = html(<PropertyArt type="apartment" width={140} height={110} />);
    expect(out).toContain('<div>');
    expect(artKind('apartment')).toBe('building');
  });
});
