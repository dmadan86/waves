/**
 * When the short "add the Speak widget" intro may show, and what it remembers.
 *
 * The intro is a sheet that claims a slot in the prompt queue
 * (`lib/promptQueue`), so it never stacks on another prompt and spends the
 * launch's one prompt and the day/week caps like the rest. On top of that, it
 * waits until somebody has a habit worth shortening:
 *
 * - signed in, and not a guest;
 * - the app opened on at least {@link MIN_OPEN_DAYS} different days;
 * - at least {@link MIN_TYPED_EXPENSES} expenses saved by typing them (personal
 *   or group);
 * - not the first session after an install or after an update;
 * - no Speak widget on the home screen already.
 *
 * And it gives up quickly: shown at most {@link MAX_SHOWS} times, "Not now"
 * rests it {@link SNOOZE_DAYS} days, and "Don't show again" or adding the
 * widget ends it for good. Settings › Home screen widget opens it any time.
 *
 * There is no native bridge that can list the widgets on the home screen, so
 * "has the widget" means the Speak widget has opened the app at least once
 * (the voice screen arrives with `?src=widget`, see `app/voice.tsx`).
 *
 * Everything that decides is pure; the storage helpers below never throw.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { addDays } from '@/lib/permissionReminders';

export const MIN_OPEN_DAYS = 2;
export const MIN_TYPED_EXPENSES = 3;
export const MAX_SHOWS = 2;
export const SNOOZE_DAYS = 7;
/** How many distinct open days are kept; only "at least two" is ever asked. */
const KEEP_DAYS = 7;

export interface IntroState {
  /** Times the intro has been put on screen by itself (not from Settings). */
  readonly shows: number;
  /** "Not now": nothing before this local day (`YYYY-MM-DD`). */
  readonly snoozeUntil: string | null;
  /** "Don't show again", or the widget was added. */
  readonly never: boolean;
}

export const EMPTY_INTRO_STATE: IntroState = { shows: 0, snoozeUntil: null, never: false };

export interface LaunchLog {
  /** The distinct local days the app was opened on, oldest first. */
  readonly days: readonly string[];
  /** The app version and OTA update the last launch ran. */
  readonly build: string | null;
}

export interface IntroFacts {
  readonly signedIn: boolean;
  readonly isGuest: boolean;
  /** Distinct days the app has been opened on. */
  readonly openDays: number;
  /** Expenses saved from a typed form. */
  readonly typedExpenses: number;
  /** The first session after an install or an update. */
  readonly freshSession: boolean;
  /** A Speak widget is on the home screen, as far as the app can tell. */
  readonly hasWidget: boolean;
  readonly state: IntroState;
  /** Local day, `YYYY-MM-DD`. */
  readonly today: string;
}

/** Pure: may the intro show by itself now? */
export function widgetIntroEligible(f: IntroFacts): boolean {
  if (!f.signedIn || f.isGuest) return false;
  if (f.hasWidget || f.freshSession) return false;
  if (f.state.never || f.state.shows >= MAX_SHOWS) return false;
  if (f.state.snoozeUntil !== null && f.today < f.state.snoozeUntil) return false;
  return f.openDays >= MIN_OPEN_DAYS && f.typedExpenses >= MIN_TYPED_EXPENSES;
}

/**
 * Pure: count this launch. A launch is "fresh" when nothing was recorded before
 * (a new install, or the first launch with this feature) or when the app
 * version or OTA update differs from the last launch's.
 */
export function noteLaunch(
  prev: LaunchLog | null,
  today: string,
  build: string,
): { log: LaunchLog; fresh: boolean } {
  const fresh = prev === null || prev.build !== build;
  const known = prev?.days ?? [];
  const days = known.includes(today) ? known : [...known, today].slice(-KEEP_DAYS);
  return { log: { days, build }, fresh };
}

/** The intro went on screen by itself. */
export const afterShown = (s: IntroState): IntroState => ({ ...s, shows: s.shows + 1 });

/** "Not now": rest a week. */
export const afterNotNow = (s: IntroState, today: string): IntroState => ({
  ...s,
  snoozeUntil: addDays(today, SNOOZE_DAYS),
});

/** "Don't show again", or the widget was added. */
export const afterNever = (s: IntroState): IntroState => ({ ...s, never: true });

/** Read a stored state; anything unreadable is a fresh start, never a throw. */
export function parseIntroState(raw: string | null): IntroState {
  if (!raw) return EMPTY_INTRO_STATE;
  try {
    const v = JSON.parse(raw) as Partial<IntroState> | null;
    if (!v || typeof v !== 'object') return EMPTY_INTRO_STATE;
    return {
      shows: typeof v.shows === 'number' && v.shows >= 0 ? v.shows : 0,
      snoozeUntil: typeof v.snoozeUntil === 'string' ? v.snoozeUntil : null,
      never: v.never === true,
    };
  } catch {
    return EMPTY_INTRO_STATE;
  }
}

export function parseLaunchLog(raw: string | null): LaunchLog | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<LaunchLog> | null;
    if (!v || typeof v !== 'object') return null;
    const days = Array.isArray(v.days) ? v.days.filter((d) => typeof d === 'string') : [];
    return { days, build: typeof v.build === 'string' ? v.build : null };
  } catch {
    return null;
  }
}

// --- storage (per phone: a home-screen widget belongs to the phone) ----------

const KEY = {
  state: 'waves.widgetIntro.state',
  launches: 'waves.widgetIntro.launches',
  typed: 'waves.widgetIntro.typed',
  widget: 'waves.widgetIntro.widgetSeen',
} as const;

const read = (key: string): Promise<string | null> => AsyncStorage.getItem(key).catch(() => null);
const write = (key: string, value: string): Promise<void> =>
  AsyncStorage.setItem(key, value).catch(() => undefined);

export async function loadIntroState(): Promise<IntroState> {
  return parseIntroState(await read(KEY.state));
}

export async function saveIntroState(state: IntroState): Promise<void> {
  await write(KEY.state, JSON.stringify(state));
}

let launch: Promise<{ openDays: number; fresh: boolean }> | null = null;

/**
 * Record this launch once per JS runtime (a cold start or an OTA reload) and
 * answer for the rest of it, so "fresh" holds for the whole session.
 */
export function recordLaunch(
  today: string,
  build: string,
): Promise<{ openDays: number; fresh: boolean }> {
  launch ??= (async () => {
    const { log, fresh } = noteLaunch(parseLaunchLog(await read(KEY.launches)), today, build);
    await write(KEY.launches, JSON.stringify(log));
    return { openDays: log.days.length, fresh };
  })();
  return launch;
}

export async function loadTypedExpenses(): Promise<number> {
  return Number(await read(KEY.typed)) || 0;
}

/** A typed form saved a new expense. Fire and forget; never throws. */
export function noteTypedExpense(): void {
  void (async () => {
    const before = await loadTypedExpenses();
    // Only "at least three" is ever asked; stop counting well past it.
    if (before < 100) await write(KEY.typed, String(before + 1));
  })();
}

export async function loadWidgetSeen(): Promise<boolean> {
  return (await read(KEY.widget)) === '1';
}

/** The Speak widget opened the app: it is on the home screen. Never throws. */
export function markWidgetUsed(): void {
  void write(KEY.widget, '1');
}

/** The steps to add the widget were shown: never offer the intro by itself again. */
export function markIntroDone(): void {
  void loadIntroState().then((s) => saveIntroState(afterNever(s)));
}
