/**
 * The one-at-a-time prompt queue: the highest live claim wins the screen, a
 * slot is granted only after its own delay, and a higher claim arriving stands
 * a waiting or showing slot straight back down.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  capAllows,
  hasFirstValue,
  PromptQueueProvider,
  SETTLE_MS,
  usePromptQueueClear,
  usePromptSlot,
} from '../src/lib/promptQueue';
import { resetOverlayBusy, setOverlayBusy } from '../src/lib/firstRun';
import { DEMO_GROUP_ID } from '../src/demo/ids';
import { firstProvider, flush, renderHook, type FakeContext } from './support/fakeReact';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
vi.mock('react/jsx-runtime', async () => (await import('./support/fakeReact')).jsxModule());
let pathname = '/';
vi.mock('expo-router', () => ({ usePathname: () => pathname }));
const OWNER = 'u1';
vi.mock('@/lib/auth', () => ({ useViewerId: () => OWNER }));
const WITH_EXPENSE = { cursors: {}, tables: { expenses: { e1: { group_id: 'g1' } } } };
const EMPTY = { cursors: {}, tables: {} };
let mirror: unknown = WITH_EXPENSE;
const queue: unknown[] = [];
vi.mock('@/sync', () => ({ useSync: () => ({ mirror, queue }) }));
const CAP_KEY = `waves.prompt_cap.${OWNER}`;

type Queue = {
  claim: (id: string, p: number, essential?: boolean, allowAfterPrompt?: boolean) => void;
  release: (id: string) => void;
  hold: (id: string) => void;
  winnerId: string | null;
};

function mountQueue() {
  const provider = renderHook(() => PromptQueueProvider({ children: null }));
  const value = () => firstProvider(provider.result.current)!.value as Queue;
  const ctx = firstProvider(provider.result.current)!.ctx as FakeContext<unknown>;
  // Consumers read the provider's latest value through this view, so a
  // re-render of a consumer sees what the provider holds now.
  const consumerValue: Queue = {
    claim: (id, p, essential, allowAfterPrompt) =>
      value().claim(id, p, essential, allowAfterPrompt),
    release: (id) => value().release(id),
    hold: (id) => value().hold(id),
    get winnerId() {
      return value().winnerId;
    },
  };
  return { value, ctx, consumerValue, provider };
}

/** A returning account with an expense, on Home past the settle: every gate open. */
async function openQueue() {
  const queueHandle = mountQueue();
  await flush();
  vi.advanceTimersByTime(SETTLE_MS);
  return queueHandle;
}

beforeEach(async () => {
  pathname = '/';
  mirror = WITH_EXPENSE;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date(2026, 11, 5, 10));
  await AsyncStorage.setItem(CAP_KEY, '[]');
});
afterEach(() => vi.useRealTimers());
afterEach(() => resetOverlayBusy());

describe('the queue', () => {
  it('grants no slot while an overlay is busy, then grants it when the overlay clears', async () => {
    const { value, ctx, consumerValue } = await openQueue();
    setOverlayBusy('intro', true);
    const phone = renderHook(
      (active: boolean) => usePromptSlot({ id: 'phone', priority: 80, active }),
      { props: true, contexts: [[ctx, consumerValue]] },
    );
    phone.rerender();
    vi.advanceTimersByTime(0);
    phone.rerender();
    expect(value().winnerId).toBeNull();
    expect(phone.result.current).toBe(false);

    setOverlayBusy('intro', false);
    phone.rerender();
    vi.advanceTimersByTime(SETTLE_MS);
    phone.rerender();
    vi.advanceTimersByTime(0);
    phone.rerender();
    expect(value().winnerId).toBe('phone');
    expect(phone.result.current).toBe(true);
  });

  it('names the highest live claim as the winner, and the next one when it releases', async () => {
    const { value } = await openQueue();
    expect(value().winnerId).toBeNull();

    value().claim('tip', 1);
    value().claim('tour', 10);
    expect(value().winnerId).toBe('tour');

    const before = value();
    value().claim('tour', 10);
    expect(value()).toBe(before);

    value().release('tour');
    expect(value().winnerId).toBe('tip');

    value().release('nobody');
    value().release('tip');
    expect(value().winnerId).toBeNull();
  });
});

describe('one prompt at a time, one per launch', () => {
  it('keeps the screen for the prompt showing, even when a higher claim arrives', async () => {
    const { value } = await openQueue();
    value().claim('backup', 70);
    value().hold('backup');
    value().claim('phone', 85);
    expect(value().winnerId).toBe('backup');

    // Dismissed: that was this launch's prompt, so the phone ask waits.
    value().release('backup');
    expect(value().winnerId).toBeNull();
  });

  it('allows only the Home tour to follow onboarding, then spends the launch allowance', async () => {
    const { value } = await openQueue();
    value().claim('tip', 10);
    value().hold('tip');
    value().release('tip');

    value().claim('tour', 100, false, true);
    value().claim('lock', 90);
    value().claim('phone', 80);
    value().claim('backup', 70);
    value().claim('tip-next', 60);
    value().claim('push', 50);
    expect(value().winnerId).toBe('tour');
    value().hold('tour');
    value().release('tour');
    expect(value().winnerId).toBeNull();
  });

  it('chooses lock, phone, backup, tip, then push when no Home tour is due', async () => {
    const { value } = await openQueue();
    value().claim('push', 50);
    value().claim('tip', 60);
    value().claim('backup', 70);
    value().claim('phone', 80);
    value().claim('lock', 90);
    expect(value().winnerId).toBe('lock');
    value().hold('lock');
    value().release('lock');
    expect(value().winnerId).toBeNull();
  });

  it('does not spend the launch on a claim that never showed (the tour)', async () => {
    const { value } = await openQueue();
    value().claim('tour', 100);
    value().claim('tip', 10);
    value().release('tour');
    expect(value().winnerId).toBe('tip');
  });

  it('ignores a hold from a slot with no live claim', async () => {
    const { value } = await openQueue();
    const before = value();
    value().hold('ghost');
    expect(value()).toBe(before);
  });
});

describe('usePromptQueueClear', () => {
  it('is clear with no provider, and clear only while nobody holds the screen', async () => {
    expect(renderHook(() => usePromptQueueClear()).result.current).toBe(true);

    const { value, ctx } = await openQueue();
    expect(
      renderHook(() => usePromptQueueClear(), { contexts: [[ctx, value()]] }).result.current,
    ).toBe(true);
    value().claim('tip', 1);
    expect(
      renderHook(() => usePromptQueueClear(), { contexts: [[ctx, value()]] }).result.current,
    ).toBe(false);
  });
});

describe('usePromptSlot', () => {
  it('is granted after its delay once it wins, and stands down when a higher claim arrives', async () => {
    const { value, ctx, consumerValue } = await openQueue();
    const tip = renderHook(
      (active: boolean) => usePromptSlot({ id: 'tip', priority: 1, active, delayMs: 500 }),
      { props: true, contexts: [[ctx, consumerValue]] },
    );
    tip.rerender();
    expect(value().winnerId).toBe('tip');
    expect(tip.result.current).toBe(false);

    vi.advanceTimersByTime(499);
    expect(tip.result.current).toBe(false);
    value().claim('tour', 10);
    tip.rerender();
    expect(tip.result.current).toBe(false);

    value().release('tour');
    tip.rerender();
    vi.advanceTimersByTime(500);
    expect(tip.result.current).toBe(true);
  });

  it('holds the screen once granted, so a later higher claim waits its turn', async () => {
    const { value, ctx, consumerValue } = await openQueue();
    const tip = renderHook(
      (active: boolean) => usePromptSlot({ id: 'tip', priority: 1, active, delayMs: 100 }),
      { props: true, contexts: [[ctx, consumerValue]] },
    );
    tip.rerender();
    vi.advanceTimersByTime(100);
    tip.rerender();
    expect(tip.result.current).toBe(true);

    value().claim('phone', 85);
    tip.rerender();
    expect(value().winnerId).toBe('tip');
    expect(tip.result.current).toBe(true);
  });

  it('releases its claim when it goes inactive or unmounts', async () => {
    const { value, ctx, consumerValue } = await openQueue();
    const slot = renderHook(
      (active: boolean) => usePromptSlot({ id: 'push', priority: 5, active }),
      { props: true, contexts: [[ctx, consumerValue]] },
    );
    expect(value().winnerId).toBe('push');

    slot.rerender(false);
    expect(value().winnerId).toBeNull();

    slot.rerender(true);
    slot.rerender();
    vi.advanceTimersByTime(0);
    expect(slot.result.current).toBe(true);

    slot.unmount();
    expect(value().winnerId).toBeNull();
  });

  it('must be inside a provider', async () => {
    expect(() => renderHook(() => usePromptSlot({ id: 'x', priority: 1, active: true }))).toThrow(
      /within a PromptQueueProvider/,
    );
  });
});

describe('quiet routes', () => {
  it('grants only essential claims while the voice screen is showing', async () => {
    pathname = '/voice';
    const { value } = await openQueue();
    value().claim('deviceLimit', 200);
    expect(value().winnerId).toBeNull();
    value().claim('phone', 100, true);
    expect(value().winnerId).toBe('phone');
  });
});

describe('settled', () => {
  it('grants nothing until Home has been on screen, uncovered, for the settle time', async () => {
    pathname = '/group/g1';
    const { value, provider } = mountQueue();
    await flush();
    value().claim('phone', 80);
    vi.advanceTimersByTime(SETTLE_MS * 2);
    expect(value().winnerId).toBeNull();

    // On Home, but the first-run decision is still open (the intro gate is up).
    pathname = '/';
    setOverlayBusy('intro', true);
    provider.rerender();
    vi.advanceTimersByTime(SETTLE_MS * 2);
    expect(value().winnerId).toBeNull();

    setOverlayBusy('intro', false);
    provider.rerender();
    vi.advanceTimersByTime(SETTLE_MS - 1);
    expect(value().winnerId).toBeNull();
    vi.advanceTimersByTime(1);
    expect(value().winnerId).toBe('phone');
  });

  it('lets an essential gate through before it settles', async () => {
    pathname = '/group/g1';
    const { value } = mountQueue();
    await flush();
    value().claim('deviceLimit', 200, true);
    expect(value().winnerId).toBe('deviceLimit');
  });
});

describe('first value', () => {
  it('holds every non-essential prompt until the account has saved something', async () => {
    mirror = EMPTY;
    const { value } = await openQueue();
    value().claim('phone', 80);
    value().claim('tour', 100, false, true);
    expect(value().winnerId).toBeNull();
    value().claim('deviceLimit', 200, true);
    expect(value().winnerId).toBe('deviceLimit');
  });

  it("is quiet for the account's first session on this phone, and marks it", async () => {
    await AsyncStorage.removeItem(CAP_KEY);
    const { value } = await openQueue();
    value().claim('phone', 80);
    expect(value().winnerId).toBeNull();
    expect(await AsyncStorage.getItem(CAP_KEY)).toBe('[]');

    // The next launch is not the first session.
    const next = await openQueue();
    next.value().claim('phone', 80);
    expect(next.value().winnerId).toBe('phone');
  });

  it('counts a saved or queued expense or capture, never the demo group', () => {
    const demo = { cursors: {}, tables: { expenses: { d: { group_id: DEMO_GROUP_ID } } } };
    expect(hasFirstValue(EMPTY as never, [])).toBe(false);
    expect(hasFirstValue(demo as never, [])).toBe(false);
    expect(hasFirstValue(WITH_EXPENSE as never, [])).toBe(true);
    expect(hasFirstValue({ cursors: {}, tables: { captures: { c: {} } } } as never, [])).toBe(true);
    expect(
      hasFirstValue(EMPTY as never, [{ kind: 'expense.create', groupId: 'g1' }] as never),
    ).toBe(true);
    expect(hasFirstValue(EMPTY as never, [{ kind: 'group.create', groupId: 'g1' }] as never)).toBe(
      false,
    );
  });
});

describe('persisted cap', () => {
  it('allows one a day and three a week', () => {
    const day = 24 * 60 * 60 * 1000;
    const now = new Date(2026, 11, 5, 10).getTime();
    expect(capAllows([], now)).toBe(true);
    expect(capAllows([now - 60_000], now)).toBe(false);
    expect(capAllows([now - day], now)).toBe(true);
    expect(capAllows([now - 3 * day, now - 2 * day, now - day], now)).toBe(false);
    expect(capAllows([now - 8 * day, now - 2 * day, now - day], now)).toBe(true);
  });

  it('carries a shown prompt across a relaunch, so the same day earns no second one', async () => {
    const first = await openQueue();
    first.value().claim('phone', 80);
    first.value().hold('phone');
    first.value().release('phone');
    await flush();
    expect(JSON.parse((await AsyncStorage.getItem(CAP_KEY))!)).toHaveLength(1);

    const relaunch = await openQueue();
    relaunch.value().claim('backup', 70);
    expect(relaunch.value().winnerId).toBeNull();
    // The tour keeps its exemption.
    relaunch.value().claim('tour', 100, false, true);
    expect(relaunch.value().winnerId).toBe('tour');

    vi.setSystemTime(new Date(2026, 11, 6, 10));
    const tomorrow = await openQueue();
    tomorrow.value().claim('backup', 70);
    expect(tomorrow.value().winnerId).toBe('backup');
  });

  it('counts neither the tour nor an essential gate', async () => {
    const { value } = await openQueue();
    value().claim('deviceLimit', 200, true);
    value().hold('deviceLimit');
    value().release('deviceLimit');
    // An essential gate does not spend the launch either.
    value().claim('phone', 80);
    expect(value().winnerId).toBe('phone');
    value().release('phone');
    value().claim('tour', 100, false, true);
    value().hold('tour');
    value().release('tour');
    await flush();
    expect(await AsyncStorage.getItem(CAP_KEY)).toBe('[]');
  });
});

describe('full-screen surfaces', () => {
  it('spend the launch when they close, though they never hold (first run, intro)', async () => {
    const { value } = await openQueue();
    value().claim('first-run', 1010);
    expect(value().winnerId).toBe('first-run');
    value().release('first-run');
    value().claim('phone', 80);
    expect(value().winnerId).toBeNull();
    value().claim('tour', 100, false, true);
    expect(value().winnerId).toBe('tour');
  });

  // The owner's report: "Add your phone number" stayed on top of the Personal
  // tab's intro cards ("Your money, all in one place"). The cards were outside
  // the queue, and a prompt on screen kept it against every later claim.
  it('take the screen from a prompt already showing, which comes back after', async () => {
    const { value, ctx, consumerValue } = await openQueue();
    const phone = renderHook(
      (active: boolean) => usePromptSlot({ id: 'phone', priority: 80, active, delayMs: 400 }),
      { props: true, contexts: [[ctx, consumerValue]] },
    );
    phone.rerender();
    vi.advanceTimersByTime(400);
    phone.rerender();
    expect(phone.result.current).toBe(true);

    const cards = renderHook(
      (active: boolean) => usePromptSlot({ id: 'personalIntro', priority: 1005, active }),
      { props: true, contexts: [[ctx, consumerValue]] },
    );
    phone.rerender();
    expect(value().winnerId).toBe('personalIntro');
    expect(phone.result.current).toBe(false);

    cards.rerender(false);
    phone.rerender();
    vi.advanceTimersByTime(400);
    phone.rerender();
    expect(value().winnerId).toBe('phone');
    expect(phone.result.current).toBe(true);
  });
});
