import { describe, expect, it } from 'vitest';
import { flagFor } from '@/components/expense/AmountHeader';

describe('flagFor', () => {
  it('maps valid currency prefixes and rejects malformed codes', () => {
    expect(flagFor('INR')).toBe('🇮🇳');
    expect(flagFor('USD')).toBe('🇺🇸');
    expect(flagFor('1BC')).toBeNull();
  });
});
