import { describe, expect, it } from 'vitest';

import { barTabFor } from '@/lib/company/barTab';

describe('barTabFor', () => {
  it.each([
    ['/c/g1', 'home'],
    ['/c/g1/pending', 'home'],
    ['/c/g1/team/hierarchy', 'team'],
    ['/c/g1/wages', 'payments'],
    ['/c/g1/vendors/123', 'vendors'],
    ['/c/g1/clients/9', 'more'],
    ['/c/g1/settings', 'more'],
    ['/c/g1/entry/new', null],
    ['/c/g10/vendors', null],
  ])('%s -> %s', (path, tab) => {
    expect(barTabFor(path, '/c/g1')).toBe(tab);
  });
});
