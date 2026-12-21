import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PersonalPlanCards } from '@/components/PersonalPlanCards';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);

const s = vi.hoisted(() => ({
  tips: [] as unknown[],
  target: null as null | { kind: 'week' | 'month'; key: string },
  calls: [] as unknown[],
}));
vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  saveTips: () => s.tips,
  recapTarget: () => s.target,
}));
vi.mock('@/lib/navigation', () => ({ router: { push: (p: unknown) => s.calls.push(p) } }));
vi.mock('@/lib/openPlanning', () => ({
  openPlanning: (seg: string, p: unknown) => s.calls.push([seg, p]),
}));
vi.mock('@/lib/personalPlanPrefs', () => ({
  pausedTips: async () => new Set(['x:']),
  openedRecaps: async () => ['week:old'],
  markRecapOpened: async () => s.calls.push('opened'),
  pauseTip: async () => s.calls.push('paused'),
}));

const tip = (kind: string, category: string | null, usual?: bigint) => ({
  kind,
  amount: 5000n,
  category,
  messageKey: kind,
  params: { amount: 5000n, category, count: 3, ...(usual ? { usual } : {}) },
});
const plan = (txns = 2) =>
  ({ currency: 'INR', today: '2026-12-21', txns: Array.from({ length: txns }) }) as never;

describe('PersonalPlanCards', () => {
  beforeEach(() => {
    H.reset();
    s.tips = [];
    s.target = null;
    s.calls = [];
  });

  it('renders nothing for a tip-only slot without a tip or with figures hidden', () => {
    expect(text(<PersonalPlanCards plan={plan()} ownerId="u" hidden={false} only="tip" />)).toBe(
      '',
    );
    s.tips = [tip('overMedian', 'food')];
    expect(text(<PersonalPlanCards plan={plan()} ownerId="u" hidden only="tip" />)).toBe('');
  });

  it('opens a week and a month recap', async () => {
    s.target = { kind: 'week', key: '2026-W51' };
    expect(
      text(<PersonalPlanCards plan={plan()} ownerId="u" hidden={false} />).length,
    ).toBeGreaterThan(0);
    await H.runEffects();
    await H.fire();
    s.target = { kind: 'month', key: '2026-11' };
    expect(text(<PersonalPlanCards plan={plan()} ownerId={null} hidden only="recap" />)).toMatch(
      /November/,
    );
    await H.fire();
    s.target = { kind: 'month', key: 'bad' };
    text(<PersonalPlanCards plan={plan()} ownerId={null} hidden={false} />);
    expect(s.calls).toContain('opened');
  });

  it('shows a tip of each kind and runs its actions', async () => {
    for (const t of [
      tip('subscriptions', null),
      tip('overMedian', 'food', 9000n),
      tip('overBudget', null),
    ]) {
      H.reset();
      s.tips = [t];
      expect(
        text(<PersonalPlanCards plan={plan(0)} ownerId="u" hidden={false} />).length,
      ).toBeGreaterThan(0);
      await H.fire();
    }
    H.reset();
    s.tips = [tip('overBudget', 'food')];
    text(<PersonalPlanCards plan={plan(0)} ownerId={null} hidden={false} />);
    await H.fire();
    expect(s.calls).toContain('/personal/subscriptions');
    expect(s.calls).toContain('paused');
  });
});
