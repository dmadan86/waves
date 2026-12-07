/**
 * The watch ⇄ phone relay contract.
 *
 * Waves' smartwatch companions (Apple Watch, Wear OS) hold no ledger logic:
 * they send small intents to the paired phone, which does the real work through
 * the same offline queue, split math and voice parser the app already uses, and
 * relays results back. This module is that contract — the message shapes and a
 * strict decoder — kept here in `@waves/core` because it is pure (no React,
 * Supabase, Node or native deps) and is the single source of truth the phone
 * bridge and both native watch apps encode against.
 *
 * Money crosses the wire as a decimal-string of minor units (bigint has no JSON
 * form), exactly like the mutation-queue boundary (`serialiseCapture`).
 */

import { CategoryId } from '../category/categories';
import { minorUnitScale } from '../money/currency';

/** Bumped only on a breaking change to the shapes below. */
export const WATCH_RELAY_VERSION = 1 as const;

/** The recent-list sizes the phone offers; the watch never asks for another. */
export const RECENT_COUNT_OPTIONS = [3, 5, 10] as const;
export type RecentCount = (typeof RECENT_COUNT_OPTIONS)[number];
export const DEFAULT_RECENT_COUNT: RecentCount = 5;

/** Clamp any stored/received number to an offered size. */
export function coerceRecentCount(value: unknown): RecentCount {
  const n = typeof value === 'number' ? value : Number(value);
  return (RECENT_COUNT_OPTIONS as readonly number[]).includes(n)
    ? (n as RecentCount)
    : DEFAULT_RECENT_COUNT;
}

/** A single row the watch renders in its recent-expenses list. */
export interface WatchRecentItem {
  /** e.g. the expense note or "Added an expense". */
  title: string;
  /** e.g. the group name, or "Personal". */
  subtitle: string;
  /** Preformatted money, e.g. "₹1,200". Formatted on the phone so the watch
   *  needs no currency tables. */
  amountText: string;
  /** Preformatted relative time, e.g. "2h ago". */
  whenText: string;
  /** Set on an expense the watch can add again in one tap (Quick add's repeat list):
   *  its name, whole-unit amount as a digit string, currency and category key. */
  repeatNote?: string;
  repeatAmount?: string;
  repeatCurrency?: string;
  repeatCategory?: string;
}

/** The categories Quick add offers on the watch; a quickAdd may carry only these. */
export const WATCH_QUICK_CATEGORIES = ['food', 'groceries', 'travel', 'shopping'] as const;

/**
 * When and where the wearer spoke or tapped, stamped on the watch. A capture can
 * reach the phone hours later (the watch queues it while the phone is away), so
 * the phone's own clock and GPS at arrival would book the wrong day and place.
 * Absent from older watch builds, and `lat`/`lng` whenever the watch had no fix.
 */
export interface WatchWhenWhere {
  /** The wearer's local calendar day, `YYYY-MM-DD`. */
  on?: string;
  lat?: number;
  lng?: number;
}

/** Messages the watch sends to the phone. */
export type WatchToPhone =
  // `id` is a stable per-intent key (a UUID the watch mints once per send). The
  // phone derives the capture id from it, so a transport-level retry of the same
  // tap is idempotent instead of creating a duplicate expense.
  // The decoded form always carries `amountMinor` in the CURRENCY's minor units
  // (see `parseWatchToPhone`); the wire carries either `amount` (whole units, sent
  // by current watches) or legacy `amountMinor` (whole units x 100).
  // `confirmedCurrency` is the currency of the last `settings` message the watch
  // received (absent on a watch that never got one, or an older build).
  | ({
      t: 'quickAdd';
      id: string;
      /** In `currency`'s minor units; when `currency` is absent, whole units. */
      amountMinor: string;
      /** Absent when the watch never received the phone's settings. */
      currency?: string;
      note: string;
      confirmedCurrency?: string;
      /** A built-in category key, from the watch's category step or a repeated expense. */
      category?: string;
    } & WatchWhenWhere)
  | ({ t: 'voiceAdd'; id: string; transcript: string } & WatchWhenWhere)
  // The metadata of a recorded clip sent as a file (`transferFile`); the audio
  // itself travels as the file, not in this message.
  | ({ t: 'voiceClip'; id: string; durationMs: number } & WatchWhenWhere)
  | { t: 'requestRecent'; count: number }
  | { t: 'notifAction'; actionId: string; objectId: string };

/** Messages the phone sends to the watch. */
export type PhoneToWatch =
  | { t: 'recent'; items: WatchRecentItem[] }
  // `currency` is the phone's default (ISO code); the watch has no currency
  // knowledge of its own, so it books a quick-add in whatever the phone relays,
  // and echoes it back as `confirmedCurrency` so the phone can tell a current watch
  // from a stale one.
  | {
      t: 'settings';
      recentCount: RecentCount;
      currency: string;
      /** Pro: Speak records audio; Free: the watch dictates text. */ audioVoice?: boolean;
    }
  | { t: 'ack'; ok: boolean; error?: string }
  // The outcome of a voice clip, keyed by the clip's id. `text` is preformatted
  // on the phone ("₹8,000 · Renny") so the watch needs no money formatting; a failure
  // carries a short `error` code the watch words itself.
  | { t: 'voiceResult'; id: string; status: WatchVoiceStatus; text: string; error?: string };

/** `added`: written as captures; `review`: waiting on the phone; `error`: nothing saved. */
export type WatchVoiceStatus = 'added' | 'review' | 'error';

/** Longest clip the watch records, and so the most the phone will accept. */
export const WATCH_VOICE_CLIP_MAX_MS = 30_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** A positive integer minor-unit amount as a string — no sign, at least one
 *  non-zero digit (so "0", "00" and "" are all rejected), and at most 12 digits
 *  (≈ 1 trillion minor units; rejects oversized inputs before BigInt conversion). */
function isPositiveMinor(value: unknown): value is string {
  return (
    typeof value === 'string' && value.length <= 12 && /^\d+$/.test(value) && /[1-9]/.test(value)
  );
}

/**
 * The minor-unit amount of a watch quick-add, for the destination currency.
 *
 * Watches send what was dialled: `amount`, whole units. A watch built before
 * that key sent `amountMinor` as whole units x 100 whatever the currency, which
 * is right only for two-decimal currencies; for JPY (0) or KWD (3) it is rescaled
 * here, where the exponent is known. Null when it cannot be read safely.
 */
function quickAddMinor(raw: Record<string, unknown>, currency: string | undefined): string | null {
  // No currency: whole units as dialled, scaled later by the phone's own default.
  if (currency === undefined) {
    return typeof raw.amount === 'string' && raw.amount.length <= 9 && isPositiveMinor(raw.amount)
      ? raw.amount
      : null;
  }
  const scale = minorUnitScale(currency.toUpperCase());
  let minor: bigint;
  if (raw.amount !== undefined) {
    if (typeof raw.amount !== 'string' || raw.amount.length > 9 || !isPositiveMinor(raw.amount)) {
      return null;
    }
    minor = BigInt(raw.amount) * scale;
  } else {
    if (!isPositiveMinor(raw.amountMinor)) return null;
    if (scale === 100n) return raw.amountMinor;
    const legacy = BigInt(raw.amountMinor);
    if (legacy % 100n !== 0n) return null;
    minor = (legacy / 100n) * scale;
  }
  const out = minor.toString();
  return out.length <= 12 ? out : null;
}

/** ISO 4217-style currency: exactly 3 ASCII letters. */
function isValidCurrency(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z]{3}$/.test(value);
}

/**
 * The currency and minor-unit amount a watch quick-add is booked in.
 *
 * The phone is the source of truth for currency. The watch's own `currency` is
 * honoured only when the watch confirms it holds the phone's current settings
 * (`confirmedCurrency` equals the phone default); otherwise a differing code is a
 * stale or never-set default (an old build starts on "USD") and the phone's
 * default wins. The dialled whole units are then rescaled to that currency.
 */
export function resolveWatchQuickAdd(
  msg: Extract<WatchToPhone, { t: 'quickAdd' }>,
  phoneDefault: string,
): { currency: string; amountMinor: bigint } {
  const home = phoneDefault.toUpperCase();
  const minor = BigInt(msg.amountMinor);
  if (msg.currency === undefined) {
    return { currency: phoneDefault, amountMinor: minor * minorUnitScale(home) };
  }
  const sent = msg.currency.toUpperCase();
  if (sent === home || msg.confirmedCurrency === home) {
    return { currency: msg.currency, amountMinor: minor };
  }
  return {
    currency: phoneDefault,
    amountMinor: (minor / minorUnitScale(sent)) * minorUnitScale(home),
  };
}

/** The wearer's day and position, kept only when well-formed; a bad one is dropped, not refused. */
function whenWhere(raw: Record<string, unknown>): WatchWhenWhere {
  const out: { on?: string; lat?: number; lng?: number } = {};
  if (typeof raw.on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.on)) {
    const d = new Date(`${raw.on}T00:00:00Z`);
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === raw.on) out.on = raw.on;
  }
  // A property list may carry numbers as strings; accept both, like durationMs.
  // A blank string is not a coordinate (Number('') is 0, a real place off Africa).
  const num = (v: unknown): unknown =>
    typeof v === 'string' ? (v.trim() === '' ? undefined : Number(v)) : v;
  const lat = num(raw.lat);
  const lng = num(raw.lng);
  if (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  ) {
    out.lat = lat;
    out.lng = lng;
  }
  return out;
}

/**
 * Decode an untrusted message from the watch, rejecting anything malformed.
 *
 * The native channels (WatchConnectivity, the Wearable Data Layer) hand across
 * loosely-typed dictionaries, so every field is checked before the bridge acts
 * on it — a bad `quickAdd` must never reach the mutation queue.
 *
 * Field length limits:
 *   id            ≤ 64 chars  (all message types)
 *   amount        whole units, ≤ 9 digits, or legacy amountMinor ≤ 12 digits (quickAdd)
 *   currency      exactly 3 ASCII letters, e.g. "INR" (quickAdd)
 *   note          ≤ 500 chars (quickAdd)
 *   transcript    ≤ 2000 chars (voiceAdd)
 *   actionId      ≤ 128 chars (notifAction)
 *   objectId      ≤ 128 chars (notifAction)
 */
export function parseWatchToPhone(raw: unknown): WatchToPhone | null {
  if (!isRecord(raw)) return null;
  // A watch that stamps a version must match ours; a versionless message is a
  // v1 watch and is accepted. Guards against an old intent being read with new
  // semantics after a breaking relay change.
  if (raw.version !== undefined && raw.version !== WATCH_RELAY_VERSION) return null;
  const id = typeof raw.id === 'string' && raw.id.length > 0 && raw.id.length <= 64 ? raw.id : null;
  switch (raw.t) {
    case 'quickAdd': {
      if (!id || typeof raw.note !== 'string') return null;
      if (raw.currency !== undefined && !isValidCurrency(raw.currency)) return null;
      if (raw.note.length > 500) return null;
      const amountMinor = quickAddMinor(raw, raw.currency);
      if (!amountMinor) return null;
      return {
        t: 'quickAdd',
        id,
        amountMinor,
        ...(raw.currency !== undefined ? { currency: raw.currency } : {}),
        note: raw.note,
        // Any built-in key (a repeat keeps its own); anything else is dropped, not refused.
        ...(typeof raw.category === 'string' &&
        (Object.values(CategoryId) as string[]).includes(raw.category)
          ? { category: raw.category }
          : {}),
        ...(isValidCurrency(raw.confirmedCurrency)
          ? { confirmedCurrency: raw.confirmedCurrency.toUpperCase() }
          : {}),
        ...whenWhere(raw),
      };
    }
    case 'voiceAdd':
      return id &&
        typeof raw.transcript === 'string' &&
        raw.transcript.trim().length > 0 &&
        raw.transcript.length <= 2000
        ? { t: 'voiceAdd', id, transcript: raw.transcript, ...whenWhere(raw) }
        : null;
    case 'voiceClip': {
      // WatchConnectivity metadata is a property list: a number may arrive as
      // an Int or a Double, never a string — but accept a numeric string too.
      const ms = typeof raw.durationMs === 'string' ? Number(raw.durationMs) : raw.durationMs;
      return id && typeof ms === 'number' && Number.isFinite(ms) && ms > 0
        ? {
            t: 'voiceClip',
            id,
            durationMs: Math.min(Math.round(ms), WATCH_VOICE_CLIP_MAX_MS),
            ...whenWhere(raw),
          }
        : null;
    }
    case 'requestRecent':
      return { t: 'requestRecent', count: coerceRecentCount(raw.count) };
    case 'notifAction':
      return typeof raw.actionId === 'string' &&
        raw.actionId.length > 0 &&
        raw.actionId.length <= 128 &&
        typeof raw.objectId === 'string' &&
        raw.objectId.length > 0 &&
        raw.objectId.length <= 128
        ? { t: 'notifAction', actionId: raw.actionId, objectId: raw.objectId }
        : null;
    default:
      return null;
  }
}

/**
 * The phone→watch side is produced only by our own code, so it needs no
 * decoder — but this keeps the shapes honest and gives the native apps a single
 * documented envelope. `version` lets a watch ignore a newer phone it can't read.
 */
export function encodePhoneToWatch(msg: PhoneToWatch): Record<string, unknown> {
  // version after the spread: a structurally compatible `msg` carrying its own
  // `version` must not override the real one.
  return { ...msg, version: WATCH_RELAY_VERSION };
}
