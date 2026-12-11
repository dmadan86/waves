/**
 * The decisions behind "Latest update ready — Restart", kept free of React,
 * storage and `expo-updates` so they can be tested on their own.
 *
 * Three questions:
 *
 *   1. **Is it time to ask the update server again?** On launch, always; on
 *      coming back to the foreground, at most once every half hour.
 *   2. **Is this a calm screen?** The offer to restart never lands on a form,
 *      an editor, a sign-in step or a payment: a restart there throws away what
 *      the person is typing. The offer waits until they are somewhere calm.
 *   3. **May this saved place be reopened after the restart?** Only a calm
 *      screen, saved moments ago, with only the query keys known to be plain
 *      view state. A one-time link (an invite token, an OAuth callback, the
 *      voice widget's `?heard=`) is never replayed.
 */

/** Foreground checks are spaced at least this far apart. */
export const OTA_FOREGROUND_THROTTLE_MS = 30 * 60 * 1000;

/** A saved place older than this is not reopened: the restart did not just happen. */
export const OTA_RESUME_MAX_AGE_MS = 2 * 60 * 1000;

export type OtaCheckTrigger = 'launch' | 'foreground';

/**
 * Whether to ask the update server now.
 *
 * Launch asks once per process (`lastCheckAt` is null until the first ask).
 * Foreground asks only when the last ask is at least `throttleMs` old, so
 * flicking between apps does not hit the server every time. A clock that went
 * backwards counts as "long enough" rather than locking checks out for good.
 */
export function shouldCheckForUpdate(
  trigger: OtaCheckTrigger,
  now: number,
  lastCheckAt: number | null,
  throttleMs: number = OTA_FOREGROUND_THROTTLE_MS,
): boolean {
  if (lastCheckAt === null) return true;
  if (trigger === 'launch') return false;
  const elapsed = now - lastCheckAt;
  return elapsed < 0 || elapsed >= throttleMs;
}

/**
 * Screens where somebody is part-way through something: entering, editing,
 * paying, signing in, or holding a one-time link. `*` is one path segment.
 * The banner waits while one of these is showing, and none of them is ever
 * reopened after a restart.
 */
const BUSY_ROUTES: readonly string[] = [
  // Signing in and first run.
  '/welcome',
  '/sign-in',
  '/sign-up',
  '/phone',
  '/verify-email',
  '/intro',
  '/start',
  '/auth',
  '/auth/*',
  '/oauth',
  '/oauth/*',
  // One-time links: invites, referrals.
  '/join',
  '/r/*',
  // Capturing an expense.
  '/voice',
  '/scan',
  '/capture',
  '/captures/paste',
  '/captures/statement',
  '/captures/messages',
  '/captures/sms/*',
  '/contact-picker',
  // Choosing a language raises its own restart question.
  '/language',
  '/settings/language',
  '/country',
  // Paying.
  '/paywall',
  '/settle-up',
  '/friends/settle-pick',
  '/friends/person/*/settle',
  '/group/*/settle',
  // Forms and editors.
  '/new-group',
  '/new-company',
  '/clone-group',
  '/add-from-another-group',
  '/profile',
  '/friends/add-person',
  '/friends/merge',
  '/group/*/add-expense',
  '/group/*/add-bills',
  '/group/*/itemize',
  '/group/*/import',
  '/group/*/invite',
  '/group/*/income-edit',
  '/group/*/recurring-edit',
  '/group/*/company-bill-form',
  '/group/*/company-entry',
  '/group/*/company-client-add',
  '/group/*/company-ticket-add',
  '/group/*/company-vendor-add',
  '/group/*/company-vendor-line',
  '/group/*/company-vendor-order',
  '/group/*/company-vendor-payment',
  '/group/*/company-vendor-receipt',
  '/group/*/company-inquiry',
  '/group/*/company-import',
  '/personal/entry',
  '/personal/setup',
  '/personal/ask',
  '/investments/add',
  '/rentals/add',
  '/rentals/tenant',
  '/vehicles/add',
  '/vehicles/licence',
  '/dates/edit',
  // Account and security steps.
  '/settings/delete-account',
  '/settings/two-step',
  '/settings/redeem',
  '/settings/feedback',
  '/settings/lock',
  '/settings/phones',
  '/settings/import',
  '/personal/import-money-manager',
  '/personal/import-spreadsheet',
  '/dev/*',
];

/**
 * A last segment that reads like a form, for screens added after this list:
 * `add`, `edit`, `new`, `…-add`, `…-edit`, `…-form`, `add-…`, `new-…`.
 */
const FORMISH_SEGMENT = /^(add|edit|new)$|^(add|new)-|-(add|edit|form)$/;

function segmentsOf(pathname: string): string[] {
  return pathname.split('/').filter((part) => part.length > 0);
}

function matches(pattern: string, segments: readonly string[]): boolean {
  const want = segmentsOf(pattern);
  if (want.length !== segments.length) return false;
  return want.every((part, index) => part === '*' || part === segments[index]);
}

/** The path part of an href: no query, no fragment. */
function pathOnly(href: string): string {
  const cut = href.search(/[?#]/);
  return cut === -1 ? href : href.slice(0, cut);
}

/**
 * Whether the screen at `pathname` is calm: nothing typed that a restart would
 * lose, and no one-time link to spend. The banner shows only here, and only a
 * calm screen is reopened after the restart.
 *
 * Unknown shapes (`+not-found`, anything with a dot-segment) are not calm.
 */
export function isCalmRoute(pathname: string | null | undefined): boolean {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) return false;
  const path = pathOnly(pathname);
  const segments = segmentsOf(path);
  if (segments.some((part) => part === '.' || part === '..' || part.startsWith('+'))) return false;
  if (segments.length > 0 && FORMISH_SEGMENT.test(segments[segments.length - 1])) return false;
  return !BUSY_ROUTES.some((pattern) => matches(pattern, segments));
}

/**
 * Query keys that only choose what a calm screen shows — a space, a tab, an
 * id. Everything else (`resume`, `token`, `heard`, `new`, `share`, `code`,
 * `payFailed`, …) is dropped, because replaying it repeats an action.
 */
const SAFE_PARAM_KEYS: ReadonlySet<string> = new Set([
  'space',
  'tab',
  'view',
  'focus',
  'q',
  'category',
  'group',
  'member',
  'key',
  'name',
  'id',
  'memberId',
  'expenseId',
  'entryId',
  'clientId',
  'vendorId',
  'ticketId',
  'orderId',
  'inquiryId',
  'ruleId',
  'docId',
  'slug',
  'month',
  'year',
]);

/** Longest param value kept; anything longer is not view state. */
const MAX_PARAM_LENGTH = 200;
/** Longest path kept. */
const MAX_PATH_LENGTH = 512;

export interface OtaResumeRecord {
  /** The screen, as `usePathname()` gives it (dynamic segments filled in). */
  readonly pathname: string;
  /** The safe query params of that screen. */
  readonly params: Readonly<Record<string, string>>;
  /** When it was saved (ms since epoch). */
  readonly savedAt: number;
}

/** Keep only the safe, short, single-valued params. */
function safeParams(
  params: Readonly<Record<string, unknown>> | null | undefined,
  pathname: string,
): Record<string, string> {
  const kept: Record<string, string> = {};
  if (!params || typeof params !== 'object') return kept;
  const segments = new Set(segmentsOf(pathname));
  for (const [key, value] of Object.entries(params)) {
    if (!SAFE_PARAM_KEYS.has(key)) continue;
    if (typeof value !== 'string' || value.length === 0 || value.length > MAX_PARAM_LENGTH) {
      continue;
    }
    // A dynamic segment (`/group/abc` with `id=abc`) is already in the path.
    if (segments.has(value) && (key === 'id' || key.endsWith('Id') || key === 'key')) continue;
    kept[key] = value;
  }
  return kept;
}

/**
 * The record to save just before restarting, or null when this screen is not
 * one to come back to.
 */
export function buildResumeRecord(
  pathname: string | null | undefined,
  params: Readonly<Record<string, unknown>> | null | undefined,
  now: number,
): OtaResumeRecord | null {
  if (typeof pathname !== 'string' || pathname.length > MAX_PATH_LENGTH) return null;
  const path = pathOnly(pathname);
  if (!isCalmRoute(path)) return null;
  return { pathname: path, params: safeParams(params, path), savedAt: now };
}

/**
 * The href to reopen after a restart, or null to stay where the app opened.
 *
 * Re-checks everything `buildResumeRecord` did, because what comes back out of
 * storage is untrusted: it could be from an older build with a different list,
 * damaged, or not from this feature at all.
 */
export function resumeHref(record: unknown, now: number): string | null {
  if (!record || typeof record !== 'object') return null;
  const { pathname, params, savedAt } = record as Partial<OtaResumeRecord>;
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return null;
  const age = now - savedAt;
  // A record from the future is a clock change or a forgery; neither is "just now".
  if (age < -5_000 || age > OTA_RESUME_MAX_AGE_MS) return null;
  if (typeof pathname !== 'string' || pathname.length > MAX_PATH_LENGTH) return null;
  if (pathname !== pathOnly(pathname) || !isCalmRoute(pathname)) return null;
  // `//host` would read as a scheme-relative URL.
  if (pathname.startsWith('//')) return null;
  const kept = safeParams(params as Record<string, unknown> | undefined, pathname);
  const query = Object.keys(kept)
    .sort((a, b) => a.localeCompare(b))
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(kept[key])}`)
    .join('&');
  return query ? `${pathname}?${query}` : pathname;
}

/** The tab roots: reopened by switching to them, not by pushing a copy. */
const TAB_ROOTS: ReadonlySet<string> = new Set(['/', '/me', '/friends', '/captures']);

export function isTabRoot(href: string): boolean {
  return TAB_ROOTS.has(pathOnly(href));
}

export interface OtaBannerInputs {
  /** An update is downloaded and waiting for a restart. */
  readonly pending: boolean;
  /** The person said "not now" this session. */
  readonly dismissed: boolean;
  /** The current screen (`usePathname()`). */
  readonly pathname: string | null | undefined;
  /** No other one-at-a-time prompt holds the screen. */
  readonly queueClear: boolean;
  /** The store-update bar is already asking (a newer binary wins). */
  readonly storeBarShowing: boolean;
}

/** The settings screen that carries its own Restart button; the banner would repeat it. */
export const OTA_SETTINGS_ROUTE = '/settings/app-updates';

/** Whether the "update ready" banner shows right now. */
export function shouldShowOtaBanner(input: OtaBannerInputs): boolean {
  return (
    input.pending &&
    input.pathname !== OTA_SETTINGS_ROUTE &&
    !input.dismissed &&
    input.queueClear &&
    !input.storeBarShowing &&
    isCalmRoute(input.pathname)
  );
}
