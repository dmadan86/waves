/**
 * Turning a stored notification into a sentence somebody can read.
 *
 * The row in `notifications` holds a `kind` and a `payload`, plus an English
 * `title`/`body` that exist only so a row is never blank. The real wording is
 * built here, from the copy table, in the reader's language — because Postgres
 * wrote that row and Postgres has no business holding three translations of
 * every sentence, nor any idea which of them this particular person reads
 * (TDR §11: en + ta + hi from day one, and ar since the layout learned to
 * mirror).
 *
 * Amounts are formatted from minor units at the same moment, for the same
 * reason: `42000` is not `₹420.00` until you know both the currency and the
 * locale, and neither was known when the row was written.
 */

import { format, money, type CurrencyCode } from '../money/index';
import { copyFor, interpolate, type NotificationKind, type NotifyingApp } from './copy';

/**
 * The facts a notification row carries. Everything is optional because a kind
 * only uses the ones it names. A missing description or group reads as the
 * language's stand-in ("An expense", "your group"); any other missing fact is
 * dropped from the sentence — never a raw `{placeholder}`, never "undefined".
 */
export interface NotificationFacts {
  /** Minor units as a decimal string; bigint, so never a JSON number. */
  readonly amount?: string;
  readonly currency?: string;
  readonly counterparty?: string;
  readonly group?: string;
  readonly description?: string;
  /** A part payment: what was owed before it, minor units. Shows as "{amount} of {owed}". */
  readonly owed?: string;
  readonly count?: string;
  /** Weekly digest: the person's own shares this week, minor units, in `currency`. */
  readonly spent?: string;
  /** The ghost member being claimed — used by the ghost-claim kinds. */
  readonly name?: string;
  /** A short free-text note a person wrote (a review note, a reply). Dropped from the sentence when absent. */
  readonly note?: string;
  /**
   * How the device that just signed in describes itself ("Pixel 9 · Android").
   * Written by `waves_register_device` from what the client reported, so it is
   * a label a person chose or a model string — never anything the server knows
   * to be true. It is shown so somebody can recognise their own phone, and the
   * mail says what to do when they cannot.
   */
  readonly device?: string;
}

export interface RenderedNotification {
  readonly title: string;
  readonly body: string;
}

/**
 * @param fallback the English title/body stored on the row, used when the kind
 * is one this build of the app has never heard of — an older client reading a
 * newer server's notification still shows something true.
 */
export function renderNotification(
  kind: string,
  facts: NotificationFacts,
  locale: string,
  fallback?: RenderedNotification,
  app: NotifyingApp = 'waves',
): RenderedNotification {
  const copy = copyFor(locale, app);
  const template = copy.notifications[kind as NotificationKind];
  if (!template) return fallback ?? { title: kind, body: '' };

  const values: Record<string, string> = {};
  if (facts.counterparty) values.actor = facts.counterparty;
  values.group = facts.group?.trim() || copy.notificationFallbacks.group;
  values.description = facts.description?.trim() || copy.notificationFallbacks.description;
  if (facts.count) values.count = facts.count;
  if (facts.name) values.name = facts.name;
  if (facts.note?.trim()) values.note = facts.note.trim();
  if (facts.device) values.device = facts.device;

  const amount = formatAmount(facts, locale);
  if (amount) values.amount = amount;
  const owed = formatAmount({ ...facts, amount: facts.owed }, locale);
  const partial = owed && facts.owed && facts.amount && BigInt(facts.owed) > BigInt(facts.amount);
  if (amount) values.amountOf = partial ? interpolate(copy.partialOf, { amount, owed }) : amount;

  return {
    title: fill(template.title, values),
    body: fill(template.body, values),
  };
}

/** Interpolate, then drop whatever placeholder had no fact behind it. */
function fill(template: string, values: Readonly<Record<string, string>>): string {
  return interpolate(template, values)
    .replace(/\{\w+\}/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/^[\s·—-]+|[\s·—-]+$/g, '')
    .replace(/\s{2,}/g, ' ');
}

function formatAmount(facts: NotificationFacts, locale: string): string | null {
  if (!facts.amount || !facts.currency) return null;
  try {
    return format(money(BigInt(facts.amount), facts.currency as CurrencyCode), { locale });
  } catch {
    // A currency this build does not know, or an amount that is not a whole
    // number of minor units. Showing the rest of the sentence beats showing
    // nothing.
    return null;
  }
}
