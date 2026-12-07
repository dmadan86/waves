import { describe, expect, it } from 'vitest';

import { isGhost } from '../src/data/types';

import {
  dismissPair,
  likelyClaim,
  mergeSuggestion,
  pairKey,
  readDismissedPairs,
  type KeyValueStore,
} from '../src/lib/duplicateMembersPure';

const ghost = (id: string, name: string) => ({
  id,
  profile_id: null,
  ghost_name: name,
  left_at: null,
  role: 'member',
});
const real = (id: string, name: string, role = 'member') => ({
  id,
  profile_id: `p-${id}`,
  ghost_name: null,
  left_at: null,
  role,
  profile: { display_name: name },
});

const memoryStore = (): KeyValueStore => {
  const data = new Map<string, string>();
  return {
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => void data.set(k, v),
  };
};

describe('likelyClaim (join prompt pre-selection)', () => {
  const claimable = [
    { memberId: 'g1', name: 'Joseph' },
    { memberId: 'g2', name: 'Vivian Anthony' },
  ];
  it('picks the placeholder a fuller name contains', () => {
    expect(likelyClaim('Salath Joseph', claimable)).toBe('g1');
  });
  it('picks a near spelling', () => {
    expect(likelyClaim('Vivin Antony', claimable)).toBe('g2');
  });
  it('selects nothing for a stranger or an empty name', () => {
    expect(likelyClaim('Priya Nair', claimable)).toBeNull();
    expect(likelyClaim('', claimable)).toBeNull();
    expect(likelyClaim(null, claimable)).toBeNull();
  });
  it('selects nothing when two placeholders fit equally', () => {
    const twins = [
      { memberId: 'a', name: 'Joseph' },
      { memberId: 'b', name: 'Joseph' },
    ];
    expect(likelyClaim('Salath Joseph', twins)).toBeNull();
  });
});

describe('mergeSuggestion (admin card)', () => {
  const members = [real('m1', 'You'), ghost('g1', 'Joseph'), real('m4', 'Salath Joseph')];

  it('suggests the placeholder and the real member for an admin', () => {
    const s = mergeSuggestion(members, true, new Set());
    expect(s?.placeholder.id).toBe('g1');
    expect(s?.into.id).toBe('m4');
  });
  it('never shows to a non-admin', () => {
    expect(mergeSuggestion(members, false, new Set())).toBeNull();
  });
  it('stays quiet for a weak match', () => {
    expect(
      mergeSuggestion([ghost('g', 'Joseph'), real('m', 'Josephine')], true, new Set()),
    ).toBeNull();
  });
  it('ignores departed members and vendors', () => {
    const gone = { ...real('m4', 'Salath Joseph'), left_at: '2026-12-01' };
    expect(mergeSuggestion([ghost('g1', 'Joseph'), gone], true, new Set())).toBeNull();
    expect(
      mergeSuggestion(
        [ghost('g1', 'Joseph'), real('v', 'Joseph Traders', 'vendor')],
        true,
        new Set(),
      ),
    ).toBeNull();
  });
  it('does not guess between two strong candidates', () => {
    const two = [ghost('g1', 'Joseph'), real('a', 'Salath Joseph'), real('b', 'Joseph Kumar')];
    expect(mergeSuggestion(two, true, new Set())).toBeNull();
  });
  it('never offers the viewer or an excluded (blocked) person as the target', () => {
    const ms = [ghost('g1', 'Joseph'), real('me', 'Salath Joseph')];
    expect(mergeSuggestion(ms, true, new Set(), (m) => m.id === 'me')).toBeNull();
    expect(mergeSuggestion(ms, true, new Set())?.into.id).toBe('me');
  });
  it('skips a dismissed pair and moves on to the next one', () => {
    const both = [...members, ghost('g2', 'Vivian Anthony'), real('m2', 'Vivin Antony')];
    const dismissed = new Set([pairKey('g1', 'm4')]);
    expect(mergeSuggestion(both, true, dismissed)?.placeholder.id).toBe('g2');
    expect(mergeSuggestion(members, true, dismissed)).toBeNull();
  });
});

describe('dismissal persistence', () => {
  it('remembers a pair per group', async () => {
    const store = memoryStore();
    await dismissPair(store, 'grp1', pairKey('g1', 'm4'));
    expect((await readDismissedPairs(store, 'grp1')).has('g1:m4')).toBe(true);
    expect((await readDismissedPairs(store, 'grp2')).size).toBe(0);
  });
  it('survives corrupt stored data and a failing store', async () => {
    const bad: KeyValueStore = {
      getItem: async () => '{not json',
      setItem: async () => {
        throw new Error('disk full');
      },
    };
    expect((await readDismissedPairs(bad, 'g')).size).toBe(0);
    expect((await dismissPair(bad, 'g', 'a:b')).has('a:b')).toBe(true);
  });
});

describe('the "testing 1" scenario, step by step', () => {
  type M = ReturnType<typeof ghost> | ReturnType<typeof real>;
  const start = (): M[] => [
    real('a', 'Madan'),
    ghost('joseph', 'Joseph'),
    ghost('vivian', 'Vivian Anthony'),
  ];
  const claimable = (members: M[]) =>
    members.filter(isGhost).map((m) => ({ memberId: m.id, name: m.ghost_name }));
  /** What an approved claim does: the placeholder row becomes the joiner. */
  const approve = (members: M[], id: string, name: string): M[] =>
    members.map((m) => (m.id === id ? (real(id, name) as M) : m));

  it('Vivin Antony and Salath Joseph both land on their placeholders: 3 members, no duplicate', () => {
    let members = start();
    expect(likelyClaim('Vivin Antony', claimable(members))).toBe('vivian');
    members = approve(members, 'vivian', 'Vivin Antony');
    expect(likelyClaim('Salath Joseph', claimable(members))).toBe('joseph');
    members = approve(members, 'joseph', 'Salath Joseph');
    expect(members).toHaveLength(3);
    expect(claimable(members)).toHaveLength(0);
    expect(mergeSuggestion(members, true, new Set())).toBeNull();
  });

  it('"I\'m new" makes a 4th member and the admin sees the card; Merge leaves 3, Not the same hides only that pair', () => {
    const members: M[] = [...start(), real('salath', 'Salath Joseph')];
    expect(members).toHaveLength(4);
    const card = mergeSuggestion(members, true, new Set());
    expect(card?.placeholder.id).toBe('joseph');
    expect(card?.into.id).toBe('salath');

    const dismissed = new Set([pairKey('joseph', 'salath')]);
    expect(mergeSuggestion(members, true, dismissed)).toBeNull();
    const more: M[] = [...members, real('vivin', 'Vivin Antony')];
    expect(mergeSuggestion(more, true, dismissed)?.placeholder.id).toBe('vivian');

    const merged = members.filter((m) => m.id !== 'joseph');
    expect(merged).toHaveLength(3);
    expect(mergeSuggestion(merged, true, new Set())).toBeNull();
  });

  it('negatives: Josephine is not pre-selected for Joseph, a non-admin sees no card, a claimed placeholder is not offered', () => {
    const members = start();
    expect(likelyClaim('Josephine', claimable(members))).toBeNull();
    const withSalath: M[] = [...members, real('salath', 'Salath Joseph')];
    expect(mergeSuggestion(withSalath, false, new Set())).toBeNull();
    const claimed = approve(members, 'joseph', 'Salath Joseph');
    expect(claimable(claimed).map((c) => c.memberId)).not.toContain('joseph');
    expect(likelyClaim('Salath Joseph', claimable(claimed))).toBeNull();
  });
});
