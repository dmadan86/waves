import { describe, expect, it } from 'vitest';

import { companyError, companyErrorText, refusalReason, RefusalReason } from '../src/index';

// What the sync function stores for a refused vendor payment: the raised code, then the detail.
const RAISED = 'OVERPAYMENT: a payment cannot exceed what is owed; record the extra as an advance';

describe('a refused vendor overpayment', () => {
  it('reads as one translated sentence in every language, never the raw text', () => {
    // The sync banner swaps its generic line for the company sentence.
    expect(refusalReason('OVERPAYMENT')).toBe(RefusalReason.Generic);
    const seen = new Set<string>();
    for (const lang of ['en', 'ta', 'hi', 'ar']) {
      for (const raw of ['OVERPAYMENT', RAISED]) {
        const text = companyErrorText(raw, lang);
        expect(text).toBeTruthy();
        expect(text).not.toMatch(/OVERPAYMENT|cannot exceed what is owed/);
        seen.add(text!);
      }
    }
    expect(seen.size).toBe(4);
    expect(companyErrorText(RAISED, 'en')).toBe(
      'This is more than is owed. Record the extra as an advance.',
    );
  });

  it('offers no "Try again": the same amount would be refused again', () => {
    expect(companyError(RAISED)?.fix).toBe('review');
  });
});
