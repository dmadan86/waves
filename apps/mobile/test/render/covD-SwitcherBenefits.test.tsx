// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Text } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  SwitcherBenefitsCard,
  SwitcherSummary,
  useSwitcherBonusRetry,
} from '@/components/personal/SwitcherBenefits';
import { activeStrings, plural } from '@/i18n';

import { mountB, wait } from './covD-F3-util';

const h = vi.hoisted(() => ({
  status: 'idle',
  settled: vi.fn(async () => false),
  claim: vi.fn(async (): Promise<unknown> => ({ kind: 'granted', questions: 5 })),
  retry: vi.fn(async (): Promise<unknown> => null),
  push: vi.fn(),
  openPlanning: vi.fn(),
}));
vi.mock('@/sync', () => ({ useSync: () => ({ status: h.status }) }));
vi.mock('@/lib/switcherBonus', () => ({
  claimSwitcherBonus: h.claim,
  retryPendingSwitcherBonus: h.retry,
  switcherBonusSettled: h.settled,
}));
vi.mock('@/lib/navigation', () => ({ router: { push: h.push, back: vi.fn() } }));
vi.mock('@/lib/openPlanning', () => ({ openPlanning: h.openPlanning }));

const t = activeStrings();
const s = t.switcher;
const qc = new QueryClient();
const withQ = (n: ReactElement) => <QueryClientProvider client={qc}>{n}</QueryClientProvider>;

const realTimeout = globalThis.setTimeout;
beforeEach(() => {
  // The claim waits 15s / retries after 20s and 60s; run those almost at once.
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) =>
    realTimeout(fn, ms && ms > 1000 ? 5 : ms)) as never);
  h.status = 'idle';
  h.push.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe('SwitcherBenefitsCard', () => {
  it('promises the bonus only when it is still open', async () => {
    const m = await mountB(<SwitcherBenefitsCard ownerId="u1" isGuest={false} />);
    expect(m.text()).toContain(s.benefitsTitle);
    expect(m.text()).toContain(s.bonusPromise);
    await m.unmount();
    h.status = 'offline';
    const m2 = await mountB(<SwitcherBenefitsCard ownerId="u1" isGuest={false} />);
    expect(m2.text()).not.toContain(s.bonusPromise);
    await m2.unmount();
    const m3 = await mountB(<SwitcherBenefitsCard ownerId="" isGuest />);
    expect(m3.text()).not.toContain(s.bonusPromise);
    await m3.unmount();
  });
});

describe('SwitcherSummary', () => {
  it('claims after the flush, shows the grant and links onward', async () => {
    const flush = vi.fn(async () => undefined);
    h.retry.mockImplementation(async () => ({ kind: 'granted', questions: 7 }));
    const m = await mountB(
      withQ(<SwitcherSummary ownerId="u1" isGuest={false} imported={3} flush={flush} />),
    );
    await wait(80);
    expect(flush).toHaveBeenCalled();
    expect(h.claim).toHaveBeenCalledWith('u1', 3);
    expect(m.text()).toContain(plural('en', 7, s.bonusGranted));
    await m.press(s.bonusAskNow);
    expect(h.push).toHaveBeenCalledWith('/personal/ask');
    await m.press(s.nextSpending);
    await m.press(s.nextSubscriptions);
    await m.press(s.nextAsk);
    await m.press(s.nextBudgets);
    expect(h.openPlanning).toHaveBeenCalledWith('budgets');
    expect(h.push).toHaveBeenCalledWith('/personal/spending');
    await m.unmount();
  });

  it('shows the pending note while the server still syncs; nothing for a guest', async () => {
    h.claim.mockImplementationOnce(async () => ({ kind: 'pending', syncing: true }));
    h.retry.mockImplementation(async () => null);
    const m = await mountB(
      withQ(
        <SwitcherSummary
          ownerId="u1"
          isGuest={false}
          imported={2}
          flush={async () => Promise.reject(new Error('x'))}
        />,
      ),
    );
    await wait(80);
    expect(m.text()).toContain(s.bonusPending);
    await m.unmount();
    const m2 = await mountB(
      withQ(<SwitcherSummary ownerId="u1" isGuest imported={0} flush={async () => undefined} />),
    );
    expect(m2.text()).not.toContain(s.nextTitle);
    await m2.unmount();
  });
});

function Retry({ id }: { id: string | null }) {
  const n = useSwitcherBonusRetry(id, false);
  return <Text>{n == null ? 'none' : `granted ${n}`}</Text>;
}

describe('useSwitcherBonusRetry', () => {
  it('reports a granted retry and ignores the rest', async () => {
    h.retry.mockImplementationOnce(async () => ({ kind: 'granted', questions: 4 }));
    const m = await mountB(withQ(<Retry id="u1" />));
    expect(m.text()).toContain('granted 4');
    await m.unmount();
    h.retry.mockImplementationOnce(async () => ({ kind: 'pending' }));
    const m2 = await mountB(withQ(<Retry id="u2" />));
    expect(m2.text()).toContain('none');
    await m2.unmount();
  });
});
