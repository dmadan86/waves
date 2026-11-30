import { describe, expect, it } from 'vitest';

import { categoryLabel, categoryToKey } from '../src/lib/company/vendorCategories';

const labels = { supplier: 'Supplier', other: 'Other' };

describe('web vendor category keys', () => {
  it('saves a key for a preset and shows it translated; old labels read as saved', () => {
    expect(categoryToKey('Supplier', labels)).toBe('supplier');
    expect(categoryToKey('Tea', labels)).toBe('Tea');
    expect(categoryLabel('supplier', { supplier: 'Lieferant' })).toBe('Lieferant');
    expect(categoryLabel('Supplier', labels)).toBe('Supplier');
  });
});
