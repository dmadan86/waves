import { describe, expect, it } from 'vitest';

import { actionBelowName } from '../src/lib/actionBelowName';

describe('actionBelowName', () => {
  it('keeps the trailing column below 1.2 and drops under the name from 1.2', () => {
    expect(actionBelowName(1)).toBe(false);
    expect(actionBelowName(1.15)).toBe(false);
    expect(actionBelowName(1.2)).toBe(true);
    expect(actionBelowName(1.3)).toBe(true);
  });
});
