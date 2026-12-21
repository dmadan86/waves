/**
 * The first-run story: what the one question ("What brings you to Waves?") picks,
 * and the example amounts the story cards show. Pure, so the tailoring is tested
 * without a screen.
 */

export const INTENTS = ['trip', 'flat', 'family', 'work', 'own'] as const;
export type Intent = (typeof INTENTS)[number];

export type StoryPage = 'add' | 'ask' | 'fewest' | 'link' | 'private' | 'spaces';

/** The pages after the two everyone sees, by the first thing picked. */
const TAIL: Record<Intent, readonly StoryPage[]> = {
  trip: ['fewest', 'link', 'private'],
  flat: ['link', 'fewest', 'private'],
  family: ['spaces', 'private'],
  work: ['spaces', 'private'],
  own: ['spaces', 'private'],
};

/** The first pick leads; nothing picked (skip, demo) means no story at all. */
export function storyPagesFor(picked: readonly Intent[]): readonly StoryPage[] {
  const lead = picked[0];
  return lead ? ['add', 'ask', ...TAIL[lead]] : [];
}

/** Tapping a tile adds it at the end (the first pick stays the lead) or removes it. */
export const togglePick = (now: readonly Intent[], key: Intent): Intent[] =>
  now.includes(key) ? now.filter((k) => k !== key) : [...now, key];

export interface StoryAmounts {
  dinner: number;
  share: number;
  asha: number;
  ravi: number;
  tom: number;
  owed: number;
  /** Three payments that settle six debts. */
  payA: number;
  payB: number;
  payC: number;
  /** Link page: one dinner for four, each share. */
  linkShare: number;
  linkTotal: number;
  personal: number;
  fees: number;
  claims: number;
}

/** Example figures sized from the sample dinner, so every market reads amounts of its own scale. */
export function storyAmounts(sample: number): StoryAmounts {
  const r = (n: number): number => Math.max(1, Math.round(n));
  // A dinner that divides three ways exactly.
  const share = r(sample * 0.67);
  const asha = r(sample * 1.7);
  const ravi = r(sample * 1.3);
  const tom = r(sample * 0.8);
  const linkShare = r(sample * 0.6);
  return {
    dinner: share * 3,
    share,
    asha,
    ravi,
    tom,
    owed: asha + ravi + tom,
    payA: r(sample * 0.9),
    payB: r(sample * 0.9),
    payC: r(sample * 0.6),
    linkShare,
    linkTotal: linkShare * 4,
    personal: r(sample * 25),
    fees: r(sample * 9),
    claims: r(sample * 8),
  };
}
