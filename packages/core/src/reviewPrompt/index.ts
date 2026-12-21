export const REVIEW_STATE_VERSION = 1;

export type WowKind = 'voice_expense' | 'receipt_scan' | 'statement_import';

export const WOW_KINDS: readonly WowKind[] = ['voice_expense', 'receipt_scan', 'statement_import'];

export interface ReviewPromptConfig {
  wowKinds: readonly WowKind[];
  triggerCounts: readonly number[];
  minInstallDays: number;
  cooldownDays: number;
  lifetimeCap: number;
  notNowLimit: number;
}

export const DEFAULT_REVIEW_CONFIG: ReviewPromptConfig = {
  wowKinds: WOW_KINDS,
  triggerCounts: [2, 5],
  minInstallDays: 3,
  cooldownDays: 90,
  lifetimeCap: 3,
  notNowLimit: 2,
};

export interface ReviewPromptState {
  v: number;
  installedAt: number | null;
  wow: Partial<Record<WowKind, number>>;
  promptCount: number;
  lastPromptAt: number | null;
  askedVersions: string[];
  notNowCount: number;
  optedOut: boolean;
  lastTriggerAnswered: number;
  [extra: string]: unknown;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const STATE_KEYS = new Set([
  'v',
  'installedAt',
  'wow',
  'promptCount',
  'lastPromptAt',
  'askedVersions',
  'notNowCount',
  'optedOut',
  'lastTriggerAnswered',
]);
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isTimestamp = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export function emptyReviewState(now: number): ReviewPromptState {
  return {
    v: REVIEW_STATE_VERSION,
    installedAt: now,
    wow: {},
    promptCount: 0,
    lastPromptAt: null,
    askedVersions: [],
    notNowCount: 0,
    optedOut: false,
    lastTriggerAnswered: 0,
  };
}

export function parseReviewState(raw: unknown, now: number): ReviewPromptState {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return emptyReviewState(now);
    }
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return emptyReviewState(now);

  const source = value as Record<string, unknown>;
  const state = emptyReviewState(now);
  const extras = Object.fromEntries(Object.entries(source).filter(([key]) => !STATE_KEYS.has(key)));
  const wowSource =
    source.wow !== null && typeof source.wow === 'object' && !Array.isArray(source.wow)
      ? (source.wow as Record<string, unknown>)
      : {};
  const wow: Partial<Record<WowKind, number>> = {};
  for (const kind of WOW_KINDS) if (isCount(wowSource[kind])) wow[kind] = wowSource[kind];

  return {
    ...extras,
    ...state,
    v: isCount(source.v) ? source.v : REVIEW_STATE_VERSION,
    installedAt: isTimestamp(source.installedAt) ? source.installedAt : now,
    wow,
    promptCount: isCount(source.promptCount) ? source.promptCount : 0,
    lastPromptAt:
      source.lastPromptAt === null
        ? null
        : isTimestamp(source.lastPromptAt)
          ? source.lastPromptAt
          : null,
    askedVersions: Array.isArray(source.askedVersions)
      ? source.askedVersions.filter((item): item is string => typeof item === 'string').slice(-20)
      : [],
    notNowCount: isCount(source.notNowCount) ? source.notNowCount : 0,
    optedOut: typeof source.optedOut === 'boolean' ? source.optedOut : false,
    lastTriggerAnswered: isCount(source.lastTriggerAnswered) ? source.lastTriggerAnswered : 0,
  };
}

export function serializeReviewState(state: ReviewPromptState): string {
  return JSON.stringify(state);
}

export function recordWow(state: ReviewPromptState, kind: WowKind): ReviewPromptState {
  if (!(WOW_KINDS as readonly string[]).includes(kind)) return { ...state };
  return { ...state, wow: { ...state.wow, [kind]: (state.wow[kind] ?? 0) + 1 } };
}

export function totalWow(
  state: ReviewPromptState,
  config: ReviewPromptConfig = DEFAULT_REVIEW_CONFIG,
): number {
  return config.wowKinds.reduce((total, kind) => total + (state.wow[kind] ?? 0), 0);
}

export interface ReviewContext {
  now: number;
  appVersion: string;
  sessionHadError: boolean;
  signedIn: boolean;
}

export type ReviewDecision =
  | { ask: true }
  | {
      ask: false;
      reason:
        | 'signed_out'
        | 'session_error'
        | 'opted_out'
        | 'lifetime_cap'
        | 'too_new'
        | 'cooldown'
        | 'version_asked'
        | 'below_trigger'
        | 'trigger_used';
    };

const triggers = (config: ReviewPromptConfig): number[] =>
  [
    ...new Set(config.triggerCounts.filter((count) => Number.isSafeInteger(count) && count > 0)),
  ].sort((a, b) => a - b);
const no = (reason: Exclude<ReviewDecision, { ask: true }>['reason']): ReviewDecision => ({
  ask: false,
  reason,
});

export function decideReviewPrompt(
  state: ReviewPromptState,
  ctx: ReviewContext,
  config: ReviewPromptConfig = DEFAULT_REVIEW_CONFIG,
): ReviewDecision {
  if (!ctx.signedIn) return no('signed_out');
  if (ctx.sessionHadError) return no('session_error');
  if (state.optedOut) return no('opted_out');
  if (state.promptCount >= config.lifetimeCap) return no('lifetime_cap');
  if (state.installedAt === null || ctx.now - state.installedAt < config.minInstallDays * DAY_MS)
    return no('too_new');
  if (state.lastPromptAt !== null && ctx.now - state.lastPromptAt < config.cooldownDays * DAY_MS)
    return no('cooldown');
  if (state.askedVersions.includes(ctx.appVersion)) return no('version_asked');
  const next = triggers(config).find((count) => count > state.lastTriggerAnswered);
  if (next === undefined) return no('trigger_used');
  if (totalWow(state, config) < next) return no('below_trigger');
  return { ask: true };
}

export function recordPromptShown(
  state: ReviewPromptState,
  ctx: { now: number; appVersion: string },
  config: ReviewPromptConfig = DEFAULT_REVIEW_CONFIG,
): ReviewPromptState {
  const used = triggers(config).filter((count) => count <= totalWow(state, config));
  return {
    ...state,
    promptCount: state.promptCount + 1,
    lastPromptAt: ctx.now,
    askedVersions: [
      ...state.askedVersions.filter((version) => version !== ctx.appVersion),
      ctx.appVersion,
    ].slice(-20),
    lastTriggerAnswered: Math.max(state.lastTriggerAnswered, ...used, 0),
  };
}

export type ReviewOutcome = 'accepted' | 'not_really' | 'not_now';

export function recordPromptOutcome(
  state: ReviewPromptState,
  outcome: ReviewOutcome,
  config: ReviewPromptConfig = DEFAULT_REVIEW_CONFIG,
): ReviewPromptState {
  if (outcome === 'not_now') {
    const notNowCount = state.notNowCount + 1;
    return { ...state, notNowCount, optedOut: state.optedOut || notNowCount >= config.notNowLimit };
  }
  return { ...state, notNowCount: 0 };
}
