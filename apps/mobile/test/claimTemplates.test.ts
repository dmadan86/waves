import { describe, expect, it } from 'vitest';

import { availableClaimTemplates, resolveClaimTemplate } from '../src/lib/claim/claimTemplates';

describe('claim templates', () => {
  it('offers the three free templates', () => {
    expect(availableClaimTemplates()).toEqual(['classic', 'compact', 'modern']);
  });

  it("the company's default overrides the employee's pick", () => {
    expect(resolveClaimTemplate({ companyDefault: 'modern', mine: 'compact' })).toBe('modern');
    expect(resolveClaimTemplate({ companyDefault: null, mine: 'compact' })).toBe('compact');
    expect(resolveClaimTemplate({ companyDefault: 'nonsense', mine: 'nope' })).toBe('classic');
  });
});
