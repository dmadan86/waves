/**
 * The first-run flow (`app/start.tsx`): who sees it, and where it sends them.
 *
 * It is for brand-new accounts only. "New" is read from facts the phone
 * already has: no groups, and neither this flag nor the old three intro cards
 * answered for the account. Anyone else is marked seen so a later empty
 * account list (a deleted group) never brings it back.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { rememberOnboardingSeen } from '@/lib/onboardingSeen';
import { parseVoiceExpenses } from '@/lib/voiceExpense';

export const INTENTS = ['trip', 'flat', 'family', 'couple', 'own'] as const;
export type Intent = (typeof INTENTS)[number];

export const isIntent = (value: unknown): value is Intent =>
  typeof value === 'string' && (INTENTS as readonly string[]).includes(value);

export type FirstRunDecision = 'wait' | 'show' | 'skip' | 'mark-existing';

/** After this long, let the app render while the first sync continues. */
export const FIRST_RUN_WAIT_TIMEOUT_MS = 3_000;

/** A timed-out wait affects presentation only; the underlying decision can still become `show`. */
export function firstRunDisplayDecision(
  decision: FirstRunDecision,
  timedOut: boolean,
): FirstRunDecision {
  return decision === 'wait' && timedOut ? 'skip' : decision;
}

export function shouldRouteToFirstRun(decision: FirstRunDecision, path: string): boolean {
  return decision === 'show' && !isInviteRoute(path);
}

export function decideFirstRun(input: {
  /** This flow's own flag; null until storage has answered. */
  seen: boolean | null;
  /** The old intro cards' flag; null until storage has answered. */
  introSeen: boolean | null;
  groupsReady: boolean;
  groupCount: number;
}): FirstRunDecision {
  if (input.seen === true) return 'skip';
  if (input.seen === null || input.introSeen === null) return 'wait';
  // Already answered the old cards: not new, and no need to hold the app for a first sync (offline launch).
  if (input.introSeen) return 'mark-existing';
  if (!input.groupsReady) return 'wait';
  return input.groupCount > 0 || input.introSeen ? 'mark-existing' : 'show';
}

/** The join screen and short invite links: the first run must not pull someone off them. */
export const isInviteRoute = (path: string): boolean =>
  path === '/join' || path.startsWith('/join?') || path.startsWith('/r/');

/**
 * Whether the device-level intro cards cover the app right now. Never on the
 * join screen or a short invite link: the cards used to pop up as the session
 * landed, swallowing the first Join tap. They wait until the person has left
 * the invite (joining takes them to the group), and are still shown then.
 */
export const shouldShowIntro = (input: {
  signedIn: boolean;
  /** The intro's flag for this account; null until storage has answered. */
  introSeen: boolean | null;
  flow: FirstRunDecision;
  path: string;
}): boolean =>
  input.signedIn && input.introSeen !== true && input.flow !== 'show' && !isInviteRoute(input.path);

/** Suggested group names, already in the person's language. */
export interface IntentNames {
  trip: string;
  flat: string;
  family: string;
  couple: string;
}

const GROUP_FOR: Record<Exclude<Intent, 'own'>, { type: string; name: keyof IntentNames }> = {
  trip: { type: 'trip', name: 'trip' },
  flat: { type: 'home', name: 'flat' },
  family: { type: 'other', name: 'family' },
  couple: { type: 'couple', name: 'couple' },
};

/** The Personal tab; swap for the questionnaire route once that screen ships. */
export const PERSONAL_ROUTE = '/me';
export const HOME_ROUTE = '/';

/**
 * Where the flow ends. The first shared intent (in the order picked) makes a
 * group; only "my own money" opens Personal; nothing picked goes Home.
 */
export function routeForIntents(intents: readonly Intent[], names: IntentNames): string {
  const shared = intents.find((i): i is Exclude<Intent, 'own'> => i !== 'own');
  if (shared) {
    const { type, name } = GROUP_FOR[shared];
    return `/new-group?type=${type}&name=${encodeURIComponent(names[name])}`;
  }
  return intents.includes('own') ? PERSONAL_ROUTE : HOME_ROUTE;
}

/** The sign-in's placeholder name is not a name anyone chose. */
export const nameForField = (displayName: string | null | undefined): string => {
  const name = (displayName ?? '').trim();
  return name === 'Guest' ? '' : name;
};

/**
 * A readable name from an email, for a joiner who never gave one: "raju.k+qa@x.com" -> "Raju K".
 * Empty when the address gives nothing to work with (a phone account has no email).
 */
export const nameFromEmail = (email: string | null | undefined): string =>
  (email ?? '')
    .split('@')[0]!
    .split('+')[0]!
    .split(/[._-]+/)
    .filter((w) => /\p{L}/u.test(w))
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
    .slice(0, 60);

export interface HeardExpense {
  note: string;
  amount: number;
  /** Everyone in the split, the speaker included; null when nobody was named. */
  people: number | null;
}

/** What the mic heard, as the three facts the confirmation shows. Null when no amount came out. */
export function summariseHeard(transcript: string): HeardExpense | null {
  const parsed = parseVoiceExpenses(transcript, []);
  const item = parsed.items[0];
  if (!item) return null;
  // The names are whatever follows "with"; the parser's own note keeps them, so lift them out.
  const withText = /\bwith\s+(.+)$/i.exec(transcript)?.[1] ?? '';
  const named = withText.split(/,|\band\b|&/i).filter((part) => part.trim()).length;
  const note = (withText ? item.note.replace(withText, '') : item.note).trim();
  return {
    note: note || item.note,
    amount: item.amountMajor,
    people: parsed.splitCount ?? (named > 0 ? named + 1 : null),
  };
}

const slot = (ownerId: string): string => `waves.first_run_flow_seen.${ownerId}`;
const answers = new Map<string, boolean>();
const listeners = new Set<() => void>();
const notify = (): void => listeners.forEach((listener) => listener());

/** Never rejects. Unreadable storage reports "seen": a phone that cannot answer must not trap anyone. */
export async function firstRunSeen(ownerId: string): Promise<boolean> {
  let seen = true;
  try {
    seen = (await AsyncStorage.getItem(slot(ownerId))) === 'yes';
  } catch {
    // keep the safe answer
  }
  answers.set(ownerId, seen);
  notify();
  return seen;
}

export async function firstRunSeenAfter(ownerId: string): Promise<void> {
  await Promise.all([rememberFirstRunSeen(ownerId), rememberOnboardingSeen(ownerId)]);
}

export async function rememberFirstRunSeen(ownerId: string): Promise<void> {
  answers.set(ownerId, true);
  notify();
  try {
    await AsyncStorage.setItem(slot(ownerId), 'yes');
  } catch {
    // costs one repeat, not a stuck screen
  }
}

/** The answer for this account: null until `firstRunSeen` has run. */
export function useFirstRunSeen(ownerId: string | null): boolean | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (ownerId ? (answers.get(ownerId) ?? null) : null),
  );
}

/** A round dinner for the sample sentence, sized to the currency so no market reads a foreign amount. */
export function sampleDinnerAmount(currency: string): number {
  const big: Record<string, number> = { INR: 1200, JPY: 5000, KRW: 50000, IDR: 150000, PKR: 4000 };
  const mid: Record<string, number> = { AED: 150, SAR: 150, MXN: 600, ZAR: 500 };
  return big[currency] ?? mid[currency] ?? 48;
}
