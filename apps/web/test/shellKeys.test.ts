import { describe, expect, it } from 'vitest';

import { filterItems, score, type PaletteItem } from '../src/lib/paletteSearch';
import { resolveKey } from '../src/lib/shortcuts';

const key = (k: string, mods: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey', boolean>> = {}) => ({
  key: k,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...mods,
});

describe('resolveKey', () => {
  it('maps single keys and the g-chord', () => {
    expect(resolveKey(key('a'), false, true)).toEqual({ action: 'add' });
    expect(resolveKey(key('?'), false, true)).toEqual({ action: 'help' });
    expect(resolveKey(key('g'), false, true)).toEqual({ action: 'pending' });
    expect(resolveKey(key('s'), true, true)).toEqual({ action: 'go', to: 'settings' });
    expect(resolveKey(key('x'), true, true)).toBeNull();
  });

  it('keeps Cmd/Ctrl+K when single keys are off, and ignores modified letters', () => {
    expect(resolveKey(key('k', { metaKey: true }), false, false)).toEqual({ action: 'palette' });
    expect(resolveKey(key('a'), false, false)).toBeNull();
    expect(resolveKey(key('a', { ctrlKey: true }), false, true)).toBeNull();
  });
});

describe('palette search', () => {
  const items: PaletteItem[] = [
    { id: '1', group: 'groups', label: 'Goa trip', href: '/g/1' },
    { id: '2', group: 'expenses', label: 'Taxi to Goa', hint: 'in Trip', href: '/g/1/expense/2' },
    { id: '3', group: 'people', label: 'Maya', href: '/g/1/members' },
  ];

  it('needs every word and ranks prefixes first', () => {
    expect(score('Goa trip', 'zzz')).toBe(0);
    expect(filterItems(items, 'goa').map((i) => i.id)).toEqual(['1', '2']);
    expect(filterItems(items, 'taxi goa').map((i) => i.id)).toEqual(['2']);
    expect(filterItems(items, '')).toHaveLength(3);
  });

  it('ignores the hint, ranks groups first and caps expenses', () => {
    const many: PaletteItem[] = [
      ...Array.from({ length: 9 }, (_, n) => ({
        id: `e${n}`,
        group: 'expenses' as const,
        label: `Dinner ${n}`,
        hint: 'in Joint Trip',
        href: '/x',
      })),
      { id: 'g', group: 'groups', label: 'Joint Trip', href: '/g/1' },
    ];
    expect(filterItems(many, 'joint').map((i) => i.id)).toEqual(['g']);
    const ids = filterItems(many, 'dinner').map((i) => i.id);
    expect(ids).toHaveLength(5);
  });
});
