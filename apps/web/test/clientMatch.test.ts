import { describe, expect, it } from 'vitest';

import { matchClients, normalizePhone } from '../src/lib/company/clientMatch';

const list = [
  { id: 'a', name: 'Ravi Kumar', phone: '+91 98765 43210' },
  { id: 'b', name: 'Ravina', phone: null },
  { id: 'c', name: 'Zed', phone: '09111111111' },
];

describe('matchClients', () => {
  it('agrees across country code and leading zero', () => {
    expect(normalizePhone('+91 98765 43210')).toBe(normalizePhone('09876543210'));
  });
  it('puts phone matches before name matches', () => {
    expect(matchClients(list, { name: 'ravi', phone: '9876543210' }).map((c) => c.id)).toEqual([
      'a',
      'b',
    ]);
  });
  it('ignores short queries', () => {
    expect(matchClients(list, { name: 'ra', phone: '123' })).toEqual([]);
  });
});
