/**
 * The pure half of first-party analytics: which events exist, and what is
 * allowed to travel with one.
 *
 * Split from `lib/events` (which owns storage and the network) so the part
 * that matters for privacy is testable in plain Node. The server enforces the
 * same lists again in `waves_track_event`; this side exists so a mistake never
 * leaves the phone in the first place.
 *
 * The rule for props: short lowercase words under a known key, nothing else.
 * No amounts, descriptions, names, phone numbers, emails or SMS text — an
 * event says *which step*, never *what the person typed*.
 */

/** Only what the database cannot work out from its own rows. */
export const EVENT_NAMES = [
  'app_installed',
  'signup_started',
  'onboarding_completed',
  'premium_viewed',
  // Waves Assistant (the voice agent and its follow-up questions). Which step
  // happened, never what was said: see `assistantTelemetry` for the props.
  'assistant_opened',
  'assistant_command',
  'assistant_followup_shown',
  'assistant_followup_answered',
  'assistant_followup_skipped',
  'assistant_followup_muted',
  'assistant_correction',
  'assistant_undo',
  'assistant_question_answered',
  'assistant_teaser_viewed',
  // One per voice clip (which engine heard it) and one per name/amount the person
  // fixed afterwards. Words and numbers about the engine, never the transcript.
  'voice_clip',
  'voice_fix',
  // Which screen (a route template, never a real id) and which key action.
  'screen_viewed',
  'feature_used',
] as const;

export type EventName = (typeof EVENT_NAMES)[number];

/** The fixed words `feature_used` may carry in `what`: a key action, never its content. */
export const FEATURES = [
  'group_created',
  'expense_group',
  'expense_personal',
  'expense_voice',
  'receipt_scan',
  'settle_up',
  'statement_import',
  'ask_question',
  'export',
  'budget_set',
  'space_switched',
  // At most once a day per install: the phone heard from its watch app, so a
  // watch with Waves on it is paired (see `trackFeatureDaily`).
  'watch_paired',
  // A home-screen widget, tile or control opened the app; `kind` says which.
  'widget_tap',
  // The one-time "Enjoying Waves?" ask: shown, and which button was pressed.
  'review_prompt_shown',
  'review_prompt_yes',
  'review_prompt_not_really',
  'review_prompt_not_now',
] as const;

export type FeatureName = (typeof FEATURES)[number];

/** The keys a prop may use, and no others. */
export const PROP_KEYS = [
  'method',
  'source',
  'medium',
  'campaign',
  'screen',
  'variant',
  // The assistant's enum words: the follow-up kind, how a step ended, which
  // path handled it, personal or group, how a mute happened, the field a
  // correction changed, and what an undo undid.
  'kind',
  'outcome',
  'path',
  'scope',
  'how',
  'field',
  'what',
  // Voice clip facts: engine, Android speech service, OS major, device make,
  // error code, and milliseconds to the first word.
  'engine',
  'service',
  'os',
  'make',
  'error',
  'ms',
  // The BCP-47 tag a voice clip asked the recogniser for, e.g. `en-us`.
  'lang',
  // The previous screen's route template, on `screen_viewed`.
  'from',
] as const;

export type EventProps = Partial<Record<(typeof PROP_KEYS)[number], string>>;

export type EventPlatform = 'ios' | 'android' | 'web';

/** A short lowercase word: `phone`, `paywall`, `settings`, `google`. */
const SAFE_VALUE = /^[a-z0-9_-]{1,32}$/;

/** Campaign tags (`source`, `medium`, `campaign`) may run to 40 characters. */
const TAG_VALUE = /^[a-z0-9_-]{1,40}$/;
/** `lang` is a lowercase BCP-47 tag, 2 to 15 characters: `en-us`, `zh-hans-cn`. */
const LANG_VALUE = /^[a-z]{2,3}(-[a-z0-9]{2,8}){0,2}$/;

const TAG_KEYS: readonly string[] = ['source', 'medium', 'campaign'];

/** `screen` and `from` carry a route template such as `group/[id]/settings`. */
const ROUTE_KEYS: readonly string[] = ['screen', 'from'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A route template: `/`-joined segments, each a fixed lowercase file name or a
 * `[param]` placeholder. A real id (uuid, number, token) never fits: no digit runs.
 */
const ROUTE_SEGMENT = /^(?:\[\.{0,3}[a-zA-Z]{1,16}\]|[a-z0-9_+-]{1,32})$/;

export function isRouteTemplate(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 64) return false;
  return value.split('/').every((part) => ROUTE_SEGMENT.test(part) && !/\d{3,}/.test(part));
}

/**
 * The template for the screen on show, from expo-router `useSegments()` (which
 * already holds `[id]`, not the value). `(group)` segments are dropped; null
 * when nothing is showing or a segment looks like real data.
 */
export function screenTemplate(segments: readonly string[]): string | null {
  const parts = segments.filter((part) => !/^\(.*\)$/.test(part));
  const template = parts.length === 0 ? 'index' : parts.join('/');
  return isRouteTemplate(template) ? template : null;
}

export function isEventName(value: unknown): value is EventName {
  return typeof value === 'string' && (EVENT_NAMES as readonly string[]).includes(value);
}

export function isInstallId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/**
 * Keeps known keys with safe values and drops everything else. Never throws
 * and never returns anything but a flat object of short strings.
 */
export function sanitizeProps(props: unknown): EventProps {
  if (typeof props !== 'object' || props === null || Array.isArray(props)) return {};
  const source = props as Record<string, unknown>;
  const clean: EventProps = {};
  for (const key of PROP_KEYS) {
    const value = source[key];
    if (typeof value !== 'string') continue;
    const ok = ROUTE_KEYS.includes(key)
      ? isRouteTemplate(value)
      : key === 'lang'
        ? value.length <= 15 && LANG_VALUE.test(value)
        : (TAG_KEYS.includes(key) ? TAG_VALUE : SAFE_VALUE).test(value);
    if (ok) clean[key] = value;
  }
  return clean;
}

export function normalizePlatform(os: string): EventPlatform | null {
  return os === 'ios' || os === 'android' || os === 'web' ? os : null;
}

/** Version strings the server will keep; anything odd is sent as nothing. */
export function normalizeVersion(version: unknown): string | null {
  return typeof version === 'string' && /^[0-9A-Za-z.+_-]{1,32}$/.test(version) ? version : null;
}

export interface EventPayload {
  p_install_id: string;
  p_name: EventName;
  p_platform: EventPlatform | null;
  p_app_version: string | null;
  p_props: EventProps;
}

/** The RPC arguments for one event, or null when it should not be sent at all. */
export function buildPayload(input: {
  installId: unknown;
  name: unknown;
  props?: unknown;
  platform: string;
  version: unknown;
}): EventPayload | null {
  if (!isInstallId(input.installId) || !isEventName(input.name)) return null;
  return {
    p_install_id: input.installId,
    p_name: input.name,
    p_platform: normalizePlatform(input.platform),
    p_app_version: normalizeVersion(input.version),
    p_props: sanitizeProps(input.props),
  };
}

/** A screen shown for less than this is a pass-through (a redirect), not a view. */
export const MIN_VIEW_MS = 1000;

/**
 * The `screen_viewed` rules, apart from React: a screen counts once it has been
 * on show for `MIN_VIEW_MS`, a repeat of the last counted screen is skipped, and
 * each view names the screen counted before it as `from`.
 */
export function screenViewTracker(
  emit: (props: { screen: string; from?: string }) => void,
  schedule: (fn: () => void, ms: number) => () => void,
): (screen: string | null) => () => void {
  let last: string | null = null;
  return (screen) => {
    if (!screen || screen === last) return () => {};
    return schedule(() => {
      emit(last ? { screen, from: last } : { screen });
      last = screen;
    }, MIN_VIEW_MS);
  };
}
