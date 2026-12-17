import { describe, expect, it } from 'vitest';
import { voiceNewGroupCurrency, voiceSaveCurrency } from '../src/lib/voiceCurrency';

describe('voice currency choice', () => {
  it('prefers spoken currency, then group currency, then fallback', () => {
    expect(voiceSaveCurrency('USD', 'INR', 'EUR')).toBe('USD');
    expect(voiceSaveCurrency(null, 'INR', 'EUR')).toBe('INR');
    expect(voiceSaveCurrency(null, null, 'EUR')).toBe('EUR');
  });
  it('uses a batch currency only when exactly one was named', () => {
    expect(voiceNewGroupCurrency(['USD', null, 'USD'], 'INR')).toBe('USD');
    expect(voiceNewGroupCurrency(['USD', 'EUR'], 'INR')).toBe('INR');
    expect(voiceNewGroupCurrency([null, null], 'INR')).toBe('INR');
  });
});
