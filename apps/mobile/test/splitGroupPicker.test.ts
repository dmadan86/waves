import { describe, expect, it } from 'vitest';

import { groupChoices, pushRecent, rankGroups } from '../src/lib/assistantInline';
import type { AgentLocalData } from '../src/lib/voiceAgentPlan';

const member = (id: string, name: string, isViewer = false) => ({
  id,
  name,
  isViewer,
  avatarUrl: null,
});
const local: AgentLocalData = {
  groups: [
    {
      id: 'a',
      name: 'Goa',
      currency: 'INR',
      members: [member('me', 'Me', true), member('r', 'Ravi')],
    },
    {
      id: 'b',
      name: '',
      currency: 'INR',
      members: [member('me', 'Me', true), member('p', 'Priya'), member('q', 'Quinn')],
    },
    { id: 'c', name: '  ', currency: 'INR', members: [member('me', 'Me', true)] },
    {
      id: 'd',
      name: 'Flat',
      currency: 'INR',
      members: [member('me', 'Me', true), member('r', 'Ravi')],
    },
    {
      id: 'e',
      name: 'flat',
      currency: 'INR',
      members: [member('me', 'Me', true), member('x', 'X'), member('y', 'Y')],
    },
    { id: 'a', name: 'Goa', currency: 'INR', members: [member('me', 'Me', true)] },
    { id: 'z', name: 'Not mine', currency: 'INR', members: [member('r', 'Ravi')] },
  ],
};

describe('group choices', () => {
  const choices = groupChoices(local, null);
  it('never has an empty label', () => {
    for (const c of choices) expect(c.name.trim().length).toBeGreaterThan(0);
    expect(choices.find((c) => c.id === 'b')?.name).toBe('Priya, Quinn');
    expect(choices.find((c) => c.id === 'c')?.name).toBe('Group');
  });
  it('lists each group once and only the ones you are in', () => {
    expect(choices.map((c) => c.id).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  it('tells groups that read the same apart', () => {
    const names = choices.filter((c) => c.id === 'd' || c.id === 'e').map((c) => c.name);
    expect(new Set(names).size).toBe(2);
  });
  it('puts the current group first', () => {
    expect(groupChoices(local, 'd')[0]?.id).toBe('d');
  });
});

describe('ranking the picker', () => {
  const all = [
    { id: '1', name: 'Zed' },
    { id: '2', name: 'Alpha' },
    { id: '3', name: 'Mid' },
    { id: '4', name: 'Beta' },
    { id: '5', name: 'Gamma' },
  ];
  it('shows up to three recents then the rest alphabetically', () => {
    const r = rankGroups(all, ['5', '1', '2', '4'], '');
    expect(r.recent.map((g) => g.id)).toEqual(['5', '1', '2']);
    expect(r.rest.map((g) => g.name)).toEqual(['Beta', 'Mid']);
  });
  it('ignores recents that no longer exist', () => {
    expect(rankGroups(all, ['gone', '3'], '').recent.map((g) => g.id)).toEqual(['3']);
  });
  it('a search is one flat list of matches', () => {
    const r = rankGroups(all, ['1'], 'AL');
    expect(r.recent).toEqual([]);
    expect(r.rest.map((g) => g.name)).toEqual(['Alpha']);
  });
  it('moves a used group to the front without repeats', () => {
    expect(pushRecent(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
    expect(pushRecent(['a', 'b'], 'x', 2)).toEqual(['x', 'a']);
  });
});
