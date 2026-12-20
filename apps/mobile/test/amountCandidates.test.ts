import { describe, expect, it } from 'vitest';

import { amountCandidates, medianMinor } from '../src/lib/voice/amountCandidates';

const scale = 100n;

describe('amountCandidates', () => {
  it('asks about 30044: 30,044, 3,004 or 344', () => {
    expect(
      amountCandidates({ heard: '30044', amountMinor: 3004400n, scale })?.map((v) => v / scale),
    ).toEqual([30044n, 3004n, 344n]);
  });
  it('offers both readings when the recogniser disagrees (fifteen vs fifty hundred)', () => {
    expect(
      amountCandidates({
        heard: 'fifteen hundred for taxi',
        amountMinor: 150000n,
        scale,
        alternativeAmounts: [500000n, 150000n],
      }),
    ).toEqual([150000n, 500000n]);
  });
  it('doubts an amount far above the usual and offers the tenth', () => {
    expect(
      amountCandidates({
        heard: 'lunch 1200',
        amountMinor: 120000n,
        scale,
        typicalMinor: 10000n,
      }),
    ).toEqual([120000n, 12000n]);
  });
  it('asks nothing for a clear single amount', () => {
    expect(amountCandidates({ heard: 'chai 30', amountMinor: 3000n, scale })).toBeNull();
    expect(amountCandidates({ heard: 'rent 1500', amountMinor: 150000n, scale })).toBeNull();
    expect(
      amountCandidates({ heard: 'lunch 120', amountMinor: 12000n, scale, typicalMinor: 10000n }),
    ).toBeNull();
  });
  it('medianMinor needs three amounts', () => {
    expect(medianMinor([1n, 2n])).toBeNull();
    expect(medianMinor([5n, 1n, 3n])).toBe(3n);
  });
});

import { scanDoubts } from '../src/lib/voice/draftDoubts';

describe('scanDoubts', () => {
  it('doubts only the row whose amount could be misheard', () => {
    const found = scanDoubts('lunch 250 and taxi 30044', [
      { key: 'a', amountMinor: 25000n, scale: 100n, alternativeAmounts: [] },
      { key: 'b', amountMinor: 3004400n, scale: 100n, alternativeAmounts: [] },
    ]);
    expect(Object.keys(found)).toEqual(['b']);
    expect(found.b?.map((v) => v / 100n)).toEqual([30044n, 3004n, 344n]);
  });
});
