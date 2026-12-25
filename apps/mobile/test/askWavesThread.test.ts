import { describe, expect, it } from 'vitest';

import { closeTurn, emptyThread } from '../src/lib/voice/askWavesThread';

describe('Ask Waves thread', () => {
  it('adds the words and Waves reply, in order, with unique ids', () => {
    const t = closeTurn(
      closeTurn(emptyThread, ' coffee 80 ', 'Added Coffee 80'),
      'who owes me',
      null,
    );
    expect(t.messages.map((m) => [m.role, m.text])).toEqual([
      ['user', 'coffee 80'],
      ['waves', 'Added Coffee 80'],
      ['user', 'who owes me'],
    ]);
    expect(new Set(t.messages.map((m) => m.id)).size).toBe(3);
  });
  it('ignores an empty turn', () => {
    expect(closeTurn(emptyThread, '  ', 'x')).toBe(emptyThread);
  });
});
