/**
 * A priority queue for the one-at-a-time prompts that fight over the first-run
 * screen — the coach-mark tour and the daily tip sheet today, more later.
 *
 * The problem it solves: on the very first Home open both the tour and the tip
 * sheet want the screen at once, and stacking a hint on top of a coach-mark is
 * noise. So each overlay claims a slot with a priority while it wants to show,
 * and only the highest-priority live claim is *granted*. When that one releases
 * (the tour finishes), the next in line is granted — after its own delay, so a
 * hint lands a beat after the tour clears rather than the same frame.
 *
 * Kept deliberately small: a claim is just an id and a number, the winner is the
 * live claim with the largest number, and a slot's `granted` is "am I the winner
 * (once my delay has passed)". No timers or ordering live in the provider; the
 * delay is the waiting slot's own concern.
 *
 * Two rules keep it from feeling like a barrage:
 *
 * - **A prompt on screen keeps it.** Once a slot is granted it holds the screen
 *   until it releases, even if a higher claim turns up meanwhile (a check that
 *   finished late). Pulling a popup out from under somebody and putting it back
 *   after the other one reads as the same popup opening twice.
 * - **One per launch.** After a prompt has been shown and dismissed, the rest
 *   wait for the next launch. The first-run Home tour may follow the full-screen
 *   onboarding flow, then spends the same allowance as every other prompt.
 *
 * And a few more so a new person is not greeted by a barrage:
 *
 * - **Settled.** Nothing but an essential gate wins until the first-run/intro
 *   decision is known (it raises overlay-busy while undecided), Home is on
 *   screen, and `SETTLE_MS` has passed since.
 * - **First value.** Non-essential prompts wait for the account's first saved
 *   expense or capture, and never show in its first session on this phone.
 * - **Persisted cap.** At most `DAY_CAP` a day and `WEEK_CAP` a week per account,
 *   across relaunches. Essential and `allowAfterPrompt` claims do not count.
 * - **Full-screen surfaces** (priority >= `FULL_SCREEN_PRIORITY`: the first-run
 *   flow, the intro cards) always take the screen, even from a prompt on it, and
 *   spend the launch's prompt when they close.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MirrorState, QueuedMutation } from '@waves/core';

import { isDemoGroupId } from '@/demo/ids';
import { useViewerId } from '@/lib/auth';
import { useVoiceBusy } from '@/lib/voiceBusy';
import { useOverlayBusyState } from '@/lib/firstRun';
import { useSync } from '@/sync';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { usePathname } from 'expo-router';

/** Focused capture screens: ordinary prompts wait while a widget cold launch is active. */
const QUIET_ROUTES = ['/voice', '/voice-assistant', '/start'];

/** Claims at or above this are full-screen surfaces, not pop-ups. */
export const FULL_SCREEN_PRIORITY = 1000;
/** Home must have been on screen this long before the first prompt. */
export const SETTLE_MS = 2000;
const DAY_CAP = 1;
const WEEK_CAP = 3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const capKey = (owner: string): string => `waves.prompt_cap.${owner}`;

/** Pure: may one more counted prompt show, given when the earlier ones did? */
export function capAllows(stamps: readonly number[], now: number): boolean {
  const today = new Date(now).toDateString();
  return (
    stamps.filter((t) => new Date(t).toDateString() === today).length < DAY_CAP &&
    stamps.filter((t) => now - t < WEEK_MS).length < WEEK_CAP
  );
}

/** Pure: has this account saved anything of its own (expense, capture, personal entry)? */
export function hasFirstValue(mirror: MirrorState, queue: readonly QueuedMutation[]): boolean {
  const { expenses = {}, captures = {}, personal_records: personal = {} } = mirror.tables;
  return (
    Object.values(expenses).some((row) => !isDemoGroupId(row.group_id as string)) ||
    Object.keys(captures).length > 0 ||
    Object.keys(personal).length > 0 ||
    queue.some((m) => /^(expense|capture|personal)\./.test(m.kind) && !isDemoGroupId(m.groupId))
  );
}

interface PromptAccount {
  readonly owner: string;
  /** No marker was stored yet: this launch is the account's first on this phone. */
  readonly firstSession: boolean;
  /** When counted prompts showed, newest last, pruned to a week. */
  readonly stamps: readonly number[];
  /** When this was read or last counted: the cap is judged as of then, for the launch. */
  readonly at: number;
}

/** Never rejects. Unreadable storage reads as a first session: quiet beats nagging. */
export async function loadPromptAccount(owner: string): Promise<PromptAccount> {
  let raw: string | null = null;
  try {
    raw = await AsyncStorage.getItem(capKey(owner));
  } catch {
    // keep the quiet answer
  }
  const at = Date.now();
  if (raw === null) return { owner, firstSession: true, stamps: [], at };
  let stamps: number[] = [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) stamps = parsed.filter((t): t is number => typeof t === 'number');
  } catch {
    // a corrupt record starts the week over
  }
  return { owner, firstSession: false, stamps, at };
}

interface PromptQueueValue {
  /** Register or update a claim; higher priority wins the screen. */
  claim: (id: string, priority: number, essential?: boolean, allowAfterPrompt?: boolean) => void;
  /** Drop a claim — the next-highest live claim becomes the winner. */
  release: (id: string) => void;
  /** A granted slot is now on screen: it keeps the screen until it releases. */
  hold: (id: string) => void;
  /** The id of the live claim with the highest priority, or `null` if none. */
  winnerId: string | null;
  /** The account has saved something and this is not its first session here. */
  firstValue: boolean;
}

const PromptQueueContext = createContext<PromptQueueValue | null>(null);

interface Claim {
  readonly priority: number;
  readonly essential: boolean;
  readonly allowAfterPrompt: boolean;
}

interface QueueState {
  readonly claims: Readonly<Record<string, Claim>>;
  /** The slot on screen right now, if any. */
  readonly holder: string | null;
  /** A prompt has been shown and dismissed this launch. */
  readonly spent: boolean;
  /** The signed-in account's first-session marker and prompt history, once read. */
  readonly account: PromptAccount | null;
}

export function PromptQueueProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<QueueState>({
    claims: {},
    holder: null,
    spent: false,
    account: null,
  });
  const pathname = usePathname();
  // A voice hold in progress is as quiet as the voice screen itself.
  const voiceBusy = useVoiceBusy();
  const overlayBusy = useOverlayBusyState();
  const quiet =
    voiceBusy ||
    overlayBusy ||
    QUIET_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));

  const owner = useViewerId();
  useEffect(() => {
    if (!owner) return undefined;
    let live = true;
    void loadPromptAccount(owner).then((account) => {
      if (live) setState((prev) => ({ ...prev, account }));
    });
    return () => {
      live = false;
    };
  }, [owner]);
  const account = state.account?.owner === owner ? state.account : null;
  // Writing it back is also what marks this first session as seen.
  useEffect(() => {
    if (account)
      void AsyncStorage.setItem(capKey(account.owner), JSON.stringify(account.stamps)).catch(
        () => undefined,
      );
  }, [account]);

  const { mirror, queue } = useSync();
  const hasValue = useMemo(() => hasFirstValue(mirror, queue), [mirror, queue]);
  const firstValue = account !== null && !account.firstSession && hasValue;

  // Latched for the launch: Home on screen with nothing over it, for SETTLE_MS.
  const [settled, setSettled] = useState(false);
  const atHome = !overlayBusy && pathname === '/';
  useEffect(() => {
    if (settled || !atHome) return undefined;
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [settled, atHome]);

  const claim = useCallback(
    (id: string, priority: number, essential = false, allowAfterPrompt = false) => {
      setState((prev) => {
        const current = prev.claims[id];
        if (
          current &&
          current.priority === priority &&
          current.essential === essential &&
          current.allowAfterPrompt === allowAfterPrompt
        )
          return prev;
        return {
          ...prev,
          claims: { ...prev.claims, [id]: { priority, essential, allowAfterPrompt } },
        };
      });
    },
    [],
  );

  const release = useCallback((id: string) => {
    setState((prev) => {
      if (!(id in prev.claims)) return prev;
      const { essential, priority } = prev.claims[id]!;
      const claims = { ...prev.claims };
      delete claims[id];
      const wasHolder = prev.holder === id;
      return {
        ...prev,
        claims,
        holder: wasHolder ? null : prev.holder,
        // An essential gate answers a need, not a nag; a full-screen surface never
        // holds but is this launch's interruption all the same.
        spent: prev.spent || (wasHolder && !essential) || priority >= FULL_SCREEN_PRIORITY,
      };
    });
  }, []);

  const hold = useCallback((id: string) => {
    setState((prev) => {
      const held = prev.claims[id];
      // A full-screen surface takes the screen without becoming the holder, so the
      // prompt it covered comes back when it closes.
      if (prev.holder === id || !held || held.priority >= FULL_SCREEN_PRIORITY) return prev;
      const counted = !held.essential && !held.allowAfterPrompt ? prev.account : null;
      const now = Date.now();
      return {
        ...prev,
        holder: id,
        account: counted
          ? {
              ...counted,
              at: now,
              stamps: [...counted.stamps.filter((t) => now - t < WEEK_MS), now],
            }
          : prev.account,
      };
    });
  }, []);

  // A full-screen surface beats everything; otherwise the prompt on screen keeps
  // it; otherwise the highest-priority eligible claim. `>` keeps the
  // first-inserted on a tie, but priorities are distinct (see the guard test).
  const winnerId = useMemo(() => {
    const { claims, holder, spent } = state;
    if (overlayBusy) return null;
    const held = holder !== null && holder in claims;
    const open = settled && firstValue;
    const capOk = account !== null && capAllows(account.stamps, account.at);
    let best: string | null = null;
    let bestPriority = -Infinity;
    for (const [id, { priority, essential, allowAfterPrompt }] of Object.entries(claims)) {
      if (priority < FULL_SCREEN_PRIORITY) {
        if (held || (quiet && !essential)) continue;
        if (!essential && (!open || (!allowAfterPrompt && (spent || !capOk)))) continue;
      }
      if (priority > bestPriority) {
        bestPriority = priority;
        best = id;
      }
    }
    return best ?? (held ? holder : null);
  }, [state, quiet, overlayBusy, settled, firstValue, account]);

  const value = useMemo<PromptQueueValue>(
    () => ({ claim, release, hold, winnerId, firstValue }),
    [claim, release, hold, winnerId, firstValue],
  );

  return <PromptQueueContext.Provider value={value}>{children}</PromptQueueContext.Provider>;
}

/**
 * Whether the screen is currently free of one-at-a-time prompts.
 *
 * Read-only participation in the queue, for a surface that is not a popup and
 * therefore should not *claim* a slot: the status banner sits at the top of
 * whatever screen is showing and would happily coexist with most things, but
 * stacking it over the tip sheet or the push ask is noise. So it stands aside
 * while somebody else has the screen and comes back when they release it.
 *
 * Deliberately not a claim. A banner can be live for the three hours of a
 * maintenance window, and a claim held that long would starve every prompt
 * below it — the guest prompt and the daily tip would simply stop appearing,
 * which is not a trade anybody asked for.
 *
 * Outside a provider it answers "clear": a surface rendered in a tree with no
 * queue has nothing to wait for.
 */
export function usePromptQueueClear(): boolean {
  const ctx = useContext(PromptQueueContext);
  return ctx ? ctx.winnerId === null : true;
}

/**
 * The account has had its first value moment (something saved, past its first
 * session here). For asks outside the queue, such as the ad consent form, that
 * must not greet a brand-new person either. False outside a provider.
 */
export function usePromptFirstValue(): boolean {
  return useContext(PromptQueueContext)?.firstValue ?? false;
}

/**
 * Claim a slot in the prompt queue while `active`, and learn whether this slot
 * is cleared to show right now.
 *
 * `granted` is true only when this slot is the queue's winner *and* its
 * `delayMs` has elapsed since it became the winner. A higher-priority claim
 * appearing while it waits pulls `granted` back to false and cancels the wait,
 * so a tip that was a beat from showing steps aside the instant the tour starts.
 * Once granted it holds the screen until it goes inactive or unmounts.
 *
 * `essential` (the device limit, the language restart) may show on quiet
 * capture routes and skips the settle, first-value and cap rules.
 * `allowAfterPrompt` (the Home tour, the post-join push ask) skips the
 * once-per-launch rule and the persisted cap.
 */
export function usePromptSlot({
  id,
  priority,
  active,
  delayMs = 0,
  essential = false,
  allowAfterPrompt = false,
}: {
  id: string;
  priority: number;
  active: boolean;
  delayMs?: number;
  essential?: boolean;
  allowAfterPrompt?: boolean;
}): boolean {
  const ctx = useContext(PromptQueueContext);
  if (!ctx) throw new Error('usePromptSlot must be used within a PromptQueueProvider');
  const { claim, release, hold, winnerId } = ctx;

  useEffect(() => {
    if (active) claim(id, priority, essential, allowAfterPrompt);
    else release(id);
    return () => release(id);
  }, [id, priority, active, essential, allowAfterPrompt, claim, release]);

  const isWinner = active && winnerId === id;
  const [granted, setGranted] = useState(false);

  // Grant from the timer callback and revoke in the cleanup, never in the effect
  // body: a synchronous setState there cascades renders (and trips the lint). A
  // zero delay still routes through the timer, one tick later — cheap and lets
  // the two paths share one shape. Losing the winner (or a delay change) runs
  // the cleanup, which clears any pending grant and pulls `granted` back down, so
  // a higher-priority claim taking over stands this slot straight back down.
  useEffect(() => {
    if (!isWinner) return undefined;
    const timer = setTimeout(() => setGranted(true), Math.max(0, delayMs));
    return () => {
      clearTimeout(timer);
      setGranted(false);
    };
  }, [isWinner, delayMs]);

  useEffect(() => {
    if (granted) hold(id);
  }, [granted, hold, id]);

  return granted;
}
