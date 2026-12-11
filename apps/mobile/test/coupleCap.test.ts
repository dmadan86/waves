/**
 * The new-group form holds a couple to two people: the maker and one other.
 * The server refuses a third (COUPLE_FULL), and a refused add used to linger on
 * the phone as a member nothing could be done to.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { GroupType } from '@/data/types';
import { COUPLE_OTHERS, coupleOverflow } from '@/lib/coupleCap';

const person = (name: string, profileId: string | null = null) => ({
  name,
  email: null,
  phone: null,
  profileId,
});

describe('coupleOverflow', () => {
  it('lets a couple hold one other person', () => {
    expect(COUPLE_OTHERS).toBe(1);
    expect(coupleOverflow(GroupType.Couple, [])).toBe(0);
    expect(coupleOverflow(GroupType.Couple, [person('Salath', 'p-1')])).toBe(0);
  });

  it('counts everyone picked past the one, account or not', () => {
    // Couple groups are moving to account-only members: no name-only exception.
    expect(
      coupleOverflow(GroupType.Couple, [person('Salath', 'p-1'), person('Vivin', 'p-2')]),
    ).toBe(1);
    expect(coupleOverflow(GroupType.Couple, [person('Salath', 'p-1'), person('Vivin')])).toBe(1);
  });

  it('leaves every other kind of group alone', () => {
    const three = [person('A'), person('B'), person('C')];
    for (const type of [GroupType.Trip, GroupType.Home, GroupType.Event, GroupType.Other]) {
      expect(coupleOverflow(type, three)).toBe(0);
    }
  });
});

describe('the new-group form', () => {
  const form = readFileSync(join(__dirname, '..', 'src', 'app', 'new-group.tsx'), 'utf8');

  it('cannot create a couple with a third person picked', () => {
    expect(form).toMatch(/const coupleFull = coupleOverflow\(type, ghosts\) > 0;/);
    expect(form).toMatch(/disabled=\{createGroup\.isPending \|\| coupleFull\}/);
    expect(form).toMatch(/if \(coupleFull\) \{\s*setError\(coupleFullText\);\s*return;/);
  });
});
