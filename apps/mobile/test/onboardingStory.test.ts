import { describe, expect, it } from 'vitest';

import { storyAmounts, storyPagesFor, togglePick } from '../src/lib/onboardingStory';

describe('storyPagesFor', () => {
  it('everyone sees add and ask first', () => {
    for (const lead of ['trip', 'flat', 'family', 'work', 'own'] as const)
      expect(storyPagesFor([lead]).slice(0, 2)).toEqual(['add', 'ask']);
  });
  it('tailors the rest to the first pick', () => {
    expect(storyPagesFor(['trip'])).toEqual(['add', 'ask', 'fewest', 'link', 'private']);
    expect(storyPagesFor(['flat'])).toEqual(['add', 'ask', 'link', 'fewest', 'private']);
    expect(storyPagesFor(['family'])).toEqual(['add', 'ask', 'spaces', 'private']);
    expect(storyPagesFor(['work'])).toEqual(['add', 'ask', 'spaces', 'private']);
    expect(storyPagesFor(['own'])).toEqual(['add', 'ask', 'spaces', 'private']);
  });
  it('the first pick leads, later picks do not reorder', () => {
    expect(storyPagesFor(['own', 'trip'])).toEqual(storyPagesFor(['own']));
  });
  it('skip or demo (nothing picked) shows no story', () => {
    expect(storyPagesFor([])).toEqual([]);
  });
});

describe('togglePick', () => {
  it('keeps pick order and removes on a second tap', () => {
    expect(togglePick(togglePick([], 'work'), 'trip')).toEqual(['work', 'trip']);
    expect(togglePick(['work', 'trip'], 'work')).toEqual(['trip']);
  });
});

describe('storyAmounts', () => {
  it.each([48, 1200, 5000, 150])('adds up for a sample of %i', (sample) => {
    const a = storyAmounts(sample);
    expect(a.share * 3).toBe(a.dinner);
    expect(a.asha + a.ravi + a.tom).toBe(a.owed);
    expect(a.linkShare * 4).toBe(a.linkTotal);
    expect(Math.min(a.share, a.payA, a.payC, a.linkShare)).toBeGreaterThan(0);
  });
});
