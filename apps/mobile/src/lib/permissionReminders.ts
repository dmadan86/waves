/**
 * When Home reminds somebody that a permission they need is off.
 *
 * One row at a time on "Needs your attention" (`pickPromptRow` still decides
 * between this and the other asks). The rules, all pure so a test can read the
 * whole policy:
 *
 * - **Not every day.** Once a reminder has been on screen, the next one waits
 *   a random 3 or 4 days ({@link reminderGapDays}). The draw is seeded per
 *   account and day ({@link seededRandom}), so it is stable across re-renders
 *   and testable, and still does not land on a fixed weekday.
 * - **Rotate.** With more than one permission off, each turn goes to the next
 *   one after the kind shown last, in {@link REMINDER_KINDS} order.
 * - **Escalate, then stop.** After a kind has been closed
 *   {@link ESCALATE_AFTER_CLOSES} times, or {@link ESCALATE_AFTER_DAYS} days
 *   after its first close, its text changes to say what they are missing.
 *   Each escalated showing rests that kind for {@link ESCALATED_REST_DAYS}
 *   days, and after {@link MAX_ESCALATIONS} of them it is never shown again.
 *   Settings still has every switch.
 * - **A grant forgets.** A kind that is back on loses its history, so if it is
 *   turned off again months later it starts gently again.
 *
 * The day showing a reminder stays put for that day (until closed or acted
 * on), so a cold launch or a re-render never swaps it for another.
 */

export type ReminderKind = 'notifications' | 'location' | 'mic';

/** The rotation order, most useful first. */
export const REMINDER_KINDS: readonly ReminderKind[] = ['notifications', 'location', 'mic'];

export const GAP_DAYS = [3, 4] as const;
export const ESCALATE_AFTER_CLOSES = 3;
export const ESCALATE_AFTER_DAYS = 7;
export const ESCALATED_REST_DAYS = 14;
export const MAX_ESCALATIONS = 2;

export interface KindHistory {
  /** Times the close (x) was pressed on this kind's row. */
  readonly closes: number;
  /** The local day (`YYYY-MM-DD`) of the first close. */
  readonly firstClosedOn: string | null;
  /** Times the escalated text has been put on screen. */
  readonly escalations: number;
  /** No row for this kind before this day. */
  readonly restUntil: string | null;
}

export interface ReminderState {
  /** The most recent showing. */
  readonly shown: {
    readonly kind: ReminderKind;
    readonly on: string;
    readonly escalated: boolean;
  } | null;
  /** The day that showing was closed or acted on: hidden for the rest of it. */
  readonly doneOn: string | null;
  /** The earliest day the next reminder may show. */
  readonly nextOn: string | null;
  readonly kinds: Readonly<Partial<Record<ReminderKind, KindHistory>>>;
}

export const EMPTY_REMINDER_STATE: ReminderState = {
  shown: null,
  doneOn: null,
  nextOn: null,
  kinds: {},
};

const EMPTY_HISTORY: KindHistory = {
  closes: 0,
  firstClosedOn: null,
  escalations: 0,
  restUntil: null,
};

export interface ReminderPick {
  readonly kind: ReminderKind;
  /** Show the "what you'll miss" text instead of the plain ask. */
  readonly escalated: boolean;
}

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` plus whole days, in UTC arithmetic so no clock change shifts it. */
export function addDays(day: string, days: number): string {
  const at = Date.parse(`${day}T00:00:00Z`);
  return new Date(at + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (both `YYYY-MM-DD`); negative when `to` is earlier. */
export function daysFrom(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/**
 * A deterministic 0..1 generator from a string seed: FNV-1a to a 32-bit
 * state, then mulberry32. Not for anything secret, only so "random" is
 * reproducible per account and day.
 */
export function seededRandom(seed: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** 3 or 4 days, drawn from `rng`. */
export function reminderGapDays(rng: () => number): number {
  return rng() < 0.5 ? GAP_DAYS[0] : GAP_DAYS[1];
}

function history(state: ReminderState, kind: ReminderKind): KindHistory {
  return state.kinds[kind] ?? EMPTY_HISTORY;
}

/** Whether this kind's next showing should carry the "what you'll miss" text. */
export function isEscalated(h: KindHistory, today: string): boolean {
  if (h.closes >= ESCALATE_AFTER_CLOSES) return true;
  return h.firstClosedOn !== null && daysFrom(h.firstClosedOn, today) >= ESCALATE_AFTER_DAYS;
}

function eligible(h: KindHistory, today: string): boolean {
  if (h.escalations >= MAX_ESCALATIONS) return false;
  return h.restUntil === null || today >= h.restUntil;
}

/**
 * Which reminder, if any, Home should show today. `off` is the kinds that are
 * off AND matter to this person (the caller decides that). Never changes state:
 * call {@link markShown} once the row is actually on screen.
 */
export function pickReminder(
  off: readonly ReminderKind[],
  state: ReminderState,
  today: string,
): ReminderPick | null {
  const shown = state.shown;
  if (shown && shown.on === today) {
    if (state.doneOn === today || !off.includes(shown.kind)) return null;
    return { kind: shown.kind, escalated: shown.escalated };
  }
  if (state.nextOn !== null && today < state.nextOn) return null;

  const candidates = REMINDER_KINDS.filter(
    (kind) => off.includes(kind) && eligible(history(state, kind), today),
  );
  if (candidates.length === 0) return null;
  // The next one after the kind shown last, wrapping round.
  const lastIndex = shown ? REMINDER_KINDS.indexOf(shown.kind) : -1;
  const kind = candidates.find((k) => REMINDER_KINDS.indexOf(k) > lastIndex) ?? candidates[0]!;
  return { kind, escalated: isEscalated(history(state, kind), today) };
}

/** The row went on screen today: start the 3–4 day gap, and count an escalation. */
export function markShown(
  state: ReminderState,
  pick: ReminderPick,
  today: string,
  rng: () => number,
): ReminderState {
  if (state.shown?.on === today && state.shown.kind === pick.kind) return state;
  const h = history(state, pick.kind);
  return {
    shown: { kind: pick.kind, on: today, escalated: pick.escalated },
    doneOn: null,
    nextOn: addDays(today, reminderGapDays(rng)),
    kinds: {
      ...state.kinds,
      [pick.kind]: pick.escalated
        ? {
            ...h,
            escalations: h.escalations + 1,
            restUntil: addDays(today, ESCALATED_REST_DAYS),
          }
        : h,
    },
  };
}

/** The close (x) was pressed: hide for today and count it toward escalation. */
export function markClosed(state: ReminderState, today: string): ReminderState {
  const kind = state.shown?.kind;
  if (!kind) return state;
  const h = history(state, kind);
  return {
    ...state,
    doneOn: today,
    kinds: {
      ...state.kinds,
      [kind]: { ...h, closes: h.closes + 1, firstClosedOn: h.firstClosedOn ?? today },
    },
  };
}

/** The action was tapped: hide for today, without counting it as a "no". */
export function markActed(state: ReminderState, today: string): ReminderState {
  return state.shown ? { ...state, doneOn: today } : state;
}

/** Kinds that are on again lose their history. Returns `state` itself when nothing changed. */
export function forgetGranted(
  state: ReminderState,
  granted: readonly ReminderKind[],
): ReminderState {
  const drop = granted.filter((kind) => state.kinds[kind] !== undefined);
  if (drop.length === 0) return state;
  const kinds = { ...state.kinds };
  for (const kind of drop) delete kinds[kind];
  return { ...state, kinds };
}

/** Read a stored state; anything unreadable is a fresh start, never a throw. */
export function parseReminderState(raw: string | null): ReminderState {
  if (!raw) return EMPTY_REMINDER_STATE;
  try {
    const value = JSON.parse(raw) as Partial<ReminderState> | null;
    if (!value || typeof value !== 'object') return EMPTY_REMINDER_STATE;
    return {
      shown: value.shown ?? null,
      doneOn: value.doneOn ?? null,
      nextOn: value.nextOn ?? null,
      kinds: value.kinds ?? {},
    };
  } catch {
    return EMPTY_REMINDER_STATE;
  }
}

/** Whether a kind's "off" state hurts this person enough to remind them. */
export function reminderMatters(
  kind: ReminderKind,
  facts: { readonly usedLocation: boolean; readonly usedVoice: boolean },
): boolean {
  if (kind === 'location') return facts.usedLocation;
  if (kind === 'mic') return facts.usedVoice;
  return true;
}
