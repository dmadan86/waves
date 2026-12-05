/**
 * When to ask somebody for their phone number, and how firmly.
 *
 * A number on the account is how friends find you (`waves_find_person` reads
 * `auth.users.phone`), so an account without one is an account nobody can add
 * by the thing they actually know about you. The ask after sign-in is the fix,
 * and it stays optional, asked only when somebody does something social
 * (invites, adds a friend, makes or joins a group — `requestPhonePrompt`),
 * never on launch.
 *
 * Not a hard wall, on purpose. Waves works without a number, App Review
 * rejects apps that demand personal data they do not need, and some people
 * cannot receive an SMS on the day they install. "Later" waits a week, then a
 * month, then the ask stops; Settings still has the row.
 *
 * The answer lives on the device, one slot per account, the same as the tour
 * (`lib/onboardingSeen`): a second account signed in on the same phone starts
 * its own count rather than inheriting somebody else's patience.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

/** Days to wait after the 1st and 2nd "Later"; the 3rd ends the unprompted asks. */
export const PHONE_PROMPT_COOLDOWN_DAYS = [7, 30] as const;

export enum PhonePromptMode {
  /** Nothing to show: a number is linked, it is cooling down, or it does not apply. */
  Hidden = 'hidden',
  /** The ask, with a "Later" that hides it for a week, then a month. */
  Soft = 'soft',
}

export interface PhonePromptState {
  /** How many times this account has pressed "Later". */
  readonly laterCount: number;
  /** The local day (`YYYY-MM-DD`) of the most recent "Later", if any. */
  readonly lastLaterOn: string | null;
}

export const EMPTY_PHONE_PROMPT_STATE: PhonePromptState = { laterCount: 0, lastLaterOn: null };

export interface PhonePromptFacts {
  /** The account already has a number. */
  readonly hasPhone: boolean;
  /** A guest: their own card already asks them to secure the account. */
  readonly isGuest: boolean;
  /** This build can verify a number at all (native Firebase is present). */
  readonly canVerify: boolean;
  /** The remote switch (`phone_link_prompt`). */
  readonly enabled: boolean;
}

/**
 * Which ask, if any. Pure, so the whole policy is one function a test can read.
 *
 * Guests are left to their own card: it carries the trial countdown this one
 * would hide, and "sign out" — this ask's last resort — would cost a guest
 * everything they entered.
 */
export function phonePromptMode(
  facts: PhonePromptFacts,
  state: PhonePromptState,
  today: string,
  /** The day the ask was last put on screen, however it was closed (see `writePhonePromptShown`). */
  shownOn: string | null = null,
): PhonePromptMode {
  // Shown today already: a cold launch, a swipe-away or a kill is not a reason to ask again today.
  if (shownOn === today) return PhonePromptMode.Hidden;
  if (!facts.enabled || !facts.canVerify || facts.hasPhone || facts.isGuest) {
    return PhonePromptMode.Hidden;
  }
  if (state.laterCount > PHONE_PROMPT_COOLDOWN_DAYS.length) return PhonePromptMode.Hidden;
  if (state.lastLaterOn && daysBetween(state.lastLaterOn, today) < cooldownDays(state.laterCount)) {
    return PhonePromptMode.Hidden;
  }
  return PhonePromptMode.Soft;
}

function cooldownDays(laterCount: number): number {
  return (
    PHONE_PROMPT_COOLDOWN_DAYS[Math.min(laterCount, PHONE_PROMPT_COOLDOWN_DAYS.length) - 1] ?? 0
  );
}

function daysBetween(from: string, to: string): number {
  const parse = (day: string): number => {
    const [year, month, date] = day.split('-').map(Number);
    return Date.UTC(year, month - 1, date);
  };
  const days = Math.floor((parse(to) - parse(from)) / 86_400_000);
  // An unreadable stored day counts as "just now": better one quiet day than a nag.
  return Number.isNaN(days) ? 0 : days;
}

/** The state after one more "Later" today. */
export function withLater(state: PhonePromptState, today: string): PhonePromptState {
  return { laterCount: state.laterCount + 1, lastLaterOn: today };
}

/** Today as `YYYY-MM-DD` in the device's own zone — the unit "Later" counts in. */
export function localDay(now: Date = new Date()): string {
  // Local getters, not `Intl` (its en-CA format is not guaranteed on Hermes, and
  // an unparseable day made "Later" never stick) and not `toISOString` (UTC).
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const slot = (ownerId: string): string => `waves.phone_prompt.${ownerId}`;

/**
 * This account's count. Never rejects.
 *
 * Unreadable storage reads as a fresh start: the worst that costs is a soft ask
 * somebody already put off today, never a wall they had not yet reached.
 */
export async function readPhonePromptState(ownerId: string): Promise<PhonePromptState> {
  try {
    const raw = await AsyncStorage.getItem(slot(ownerId));
    if (!raw) return EMPTY_PHONE_PROMPT_STATE;
    const parsed = JSON.parse(raw) as Partial<PhonePromptState>;
    const laterCount =
      typeof parsed.laterCount === 'number' && parsed.laterCount >= 0 ? parsed.laterCount : 0;
    if (typeof parsed.lastLaterOn !== 'string') return { laterCount, lastLaterOn: null };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(parsed.lastLaterOn)) {
      // Saved in an older, unreadable format: restart the cooldown from today, once.
      const fixed = { laterCount, lastLaterOn: localDay() };
      await writePhonePromptState(ownerId, fixed);
      return fixed;
    }
    return { laterCount, lastLaterOn: parsed.lastLaterOn };
  } catch {
    return EMPTY_PHONE_PROMPT_STATE;
  }
}

/** Remember this account's count. Never rejects. */
export async function writePhonePromptState(
  ownerId: string,
  state: PhonePromptState,
): Promise<void> {
  try {
    await AsyncStorage.setItem(slot(ownerId), JSON.stringify(state));
  } catch {
    // A write that fails costs one repeat of the soft ask.
  }
}

const shownSlot = (ownerId: string): string => `waves.phone_prompt_shown.${ownerId}`;

/** The local day this account was last shown the ask, or null. Never rejects. */
export async function readPhonePromptShown(ownerId: string): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(shownSlot(ownerId));
    return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** Record that the ask was shown today, so only "Later" being missed cannot bring it back this day. Never rejects. */
export async function writePhonePromptShown(ownerId: string, today: string): Promise<void> {
  try {
    await AsyncStorage.setItem(shownSlot(ownerId), today);
  } catch {
    // Costs one repeat of the ask.
  }
}

type Listener = () => void;
const listeners = new Set<Listener>();

/** A social action just happened (invite, add friend, create or join a group): the card may ask. */
export function requestPhonePrompt(): void {
  listeners.forEach((listener) => listener());
}

export function onPhonePrompt(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
