import { describe, expect, it } from 'vitest';
import { heardSegments, savedPeople, swappedName, swapPerson } from '../src/lib/voiceHeardPure';

describe('heard voice names and saved people', () => {
  it('builds ordered segments around recognized spans and deduplicates people', () => {
    const name = { text: 'Ravi', start: 5, end: 9, memberId: 'a' };
    expect(heardSegments('paid Ravi today', [name])).toEqual([
      { text: 'paid ' },
      { text: 'Ravi', name },
      { text: ' today' },
    ]);
    expect(savedPeople({ payers: { a: 2n }, participants: ['a', 'b'] } as never)).toEqual([
      'a',
      'b',
    ]);
  });
  it('learns only a one-for-one replacement and swaps payer and participant ids', () => {
    const name = { text: 'Ravi', start: 0, end: 4, memberId: 'a' };
    expect(swappedName([name], ['a'], ['b'])).toEqual({ heard: 'Ravi', from: 'a', to: 'b' });
    expect(swappedName([name], ['a'], ['b', 'c'])).toBeNull();
    expect(
      swapPerson({ payers: { a: 2n }, participants: ['a', 'b', 'a'] } as never, 'a', 'b'),
    ).toEqual({ payers: { b: 2n }, participants: ['b'] });
  });
});
