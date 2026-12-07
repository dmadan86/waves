/**
 * What the phone does with a voice clip the watch recorded — the pure half.
 *
 * Decoding the file event, and turning a transcript (free path) or the
 * `voice-agent` response (Pro path) into captures plus the one line the watch
 * shows. Nothing here touches the microphone, the network or the ledger; the
 * bridge does the I/O and feeds the results in.
 *
 * The safety is the existing `voiceAdd` path's: money only ever lands as
 * unassigned captures the person files on the phone, and a sentence that names
 * someone else as the payer is refused, because a capture cannot hold who paid.
 */

import {
  format as formatMoney,
  money as toMoney,
  parseWatchToPhone,
  type VoiceAgentResponse,
  type ExpenseLocation,
  type WatchVoiceStatus,
  type WatchWhenWhere,
} from '@waves/core';

import { parseVoiceExpenses, type VoiceGroupRef } from '@/lib/voiceExpense';

export interface WatchClip {
  id: string;
  durationMs: number;
  uri: string;
  /** When and where it was recorded, as the watch stamped it. */
  where: WatchWhenWhere;
}

/** Decode a `onWatchFile` event. Null for anything that is not a well-formed clip. */
export function parseWatchClip(event: unknown): WatchClip | null {
  if (typeof event !== 'object' || event === null) return null;
  const { uri, metadata } = event as { uri?: unknown; metadata?: unknown };
  if (typeof uri !== 'string' || uri.length === 0) return null;
  const msg = parseWatchToPhone(metadata);
  if (!msg || msg.t !== 'voiceClip') return null;
  const { on, lat, lng } = msg;
  return { id: msg.id, durationMs: msg.durationMs, uri, where: { on, lat, lng } };
}

export interface ClipCapture {
  amountMinor: bigint;
  currency: string;
  note: string;
  /** The group the sentence named; Review offers it as the destination. */
  targetGroupId?: string;
}

export interface ClipOutcome {
  captures: ClipCapture[];
  /** The text the captures were made from, kept as the capture's raw text. */
  rawText: string;
  result: { status: WatchVoiceStatus; text: string; error?: string };
}

export interface ClipContext {
  groups: readonly VoiceGroupRef[];
  defaultCurrency: string;
  locale: string;
}

const failure = (error: string, rawText = ''): ClipOutcome => ({
  captures: [],
  rawText,
  result: { status: 'error', text: '', error },
});

/** "₹8,000 · Renny" — or "2 expenses · ₹1,300" when several were heard. */
export function describeCaptures(captures: readonly ClipCapture[], locale: string): string {
  const fmt = (c: ClipCapture): string => {
    try {
      return formatMoney(toMoney(c.amountMinor, c.currency), { locale });
    } catch {
      return `${c.amountMinor.toString()} ${c.currency}`;
    }
  };
  if (captures.length === 1) {
    const only = captures[0] as ClipCapture;
    return only.note ? `${fmt(only)} · ${only.note}` : fmt(only);
  }
  return captures.map(fmt).join(' + ');
}

/** Captures from a transcript, by the same parser and guards as `voiceAdd`. */
function capturesFromTranscript(transcript: string, ctx: ClipContext): ClipCapture[] {
  const result = parseVoiceExpenses(transcript, ctx.groups);
  const target = result.group?.kind === 'existing' ? { targetGroupId: result.group.groupId } : {};
  // "Madan paid 500": a capture cannot hold who paid, so it is not booked as
  // the wearer's own amount — it goes to Review as the sentence, like any
  // sentence with no amount. Nothing said on the wrist is dropped.
  const someoneElsePaid = result.intent?.payer.explicit && result.intent.payer.kind === 'member';
  const captures = someoneElsePaid
    ? []
    : result.items
        .filter((item) => item.amountMinor > 0n)
        .map((item) => ({
          amountMinor: item.amountMinor,
          currency: item.currency ?? ctx.defaultCurrency,
          note: item.note,
          ...target,
        }));
  if (captures.length > 0) return captures;
  // Amount 0 is Review's "amount unknown" row; date and place still come with it.
  return [
    { amountMinor: 0n, currency: ctx.defaultCurrency, note: transcript.slice(0, 120), ...target },
  ];
}

/** True when the capture is only the sentence, waiting for an amount in Review. */
const heardOnly = (captures: readonly ClipCapture[]): boolean =>
  captures.length === 1 && captures[0]?.amountMinor === 0n;

const reply = (captures: ClipCapture[], locale: string, review: boolean): ClipOutcome['result'] =>
  heardOnly(captures)
    ? { status: 'review', text: captures[0]?.note ?? '' }
    : { status: review ? 'review' : 'added', text: describeCaptures(captures, locale) };

/** The free path: a transcript from on-device recognition. */
export function outcomeFromTranscript(transcript: string, ctx: ClipContext): ClipOutcome {
  const text = transcript.trim();
  if (text.length === 0) return failure('nothing-heard');
  const captures = capturesFromTranscript(text, ctx);
  return { captures, rawText: text, result: reply(captures, ctx.locale, false) };
}

/**
 * The Pro path: what `voice-agent` proposed for the clip.
 *
 * Only a personal spend is taken from the agent's own fields. Anything it
 * proposes beyond that — a group expense, a split, a settlement, a new group —
 * needs a confirmation the wrist cannot give, so the money in the sentence is
 * saved the same safe way as a free-path clip (unassigned, via the transcript)
 * and reported as `review`; the non-expense actions are not run at all.
 */
export function outcomeFromAgent(response: VoiceAgentResponse, ctx: ClipContext): ClipOutcome {
  const transcript = response.transcript.trim();
  const captures: ClipCapture[] = [];
  let beyondPersonal = false;

  for (const action of response.actions) {
    if (action.type === 'add_personal' && /^\d+$/.test(action.amountMinor)) {
      const amountMinor = BigInt(action.amountMinor);
      if (amountMinor > 0n) {
        captures.push({
          amountMinor,
          currency: action.currency,
          note: action.description.trim(),
        });
        continue;
      }
    }
    beyondPersonal = true;
  }

  // Agent-proposed personal captures win; otherwise the sentence itself goes
  // to Review — with its amount when it had one, as "amount unknown" if not.
  if (captures.length === 0 && transcript.length > 0) {
    captures.push(...capturesFromTranscript(transcript, ctx));
  }

  if (captures.length === 0) {
    // Nothing was heard at all: if the agent asked something, say that.
    const ask = response.clarify?.trim() || response.answer?.trim();
    return {
      captures: [],
      rawText: transcript,
      result: { status: 'error', text: ask ?? '', error: ask ? 'clarify' : 'nothing-heard' },
    };
  }
  return { captures, rawText: transcript, result: reply(captures, ctx.locale, beyondPersonal) };
}

export interface ClipDeps {
  /** Pro advanced voice is on for this person (server-checked). */
  agentEnabled: boolean;
  ctx: ClipContext;
  /** Base64 of the clip, for the agent. Throws when the file is unreadable. */
  readBase64: (uri: string) => Promise<string>;
  /** The `voice-agent` call, audio mode. */
  callAgent: (clip: {
    audioBase64: string;
    durationMs: number;
  }) => Promise<
    { kind: 'ok'; response: VoiceAgentResponse } | { kind: 'quota' | 'unavailable' | 'error' }
  >;
  /** On-device file transcription; null when it could not run or heard nothing. */
  transcribe: (uri: string) => Promise<string | null>;
}

/**
 * Turn one clip into an outcome.
 *
 * Pro people get the agent first; a quota, an outage or any failure there falls
 * through to on-device transcription of the same file, so a clip is only lost
 * when both fail.
 */
export async function processClip(clip: WatchClip, deps: ClipDeps): Promise<ClipOutcome> {
  if (deps.agentEnabled) {
    try {
      const audioBase64 = await deps.readBase64(clip.uri);
      const called = await deps.callAgent({ audioBase64, durationMs: clip.durationMs });
      if (called.kind === 'ok') return outcomeFromAgent(called.response, deps.ctx);
    } catch {
      // Unreadable file or a thrown call — try the free path below.
    }
  }
  let transcript: string | null = null;
  try {
    transcript = await deps.transcribe(clip.uri);
  } catch {
    transcript = null;
  }
  if (transcript === null) return clipFailure('failed');
  return outcomeFromTranscript(transcript, deps.ctx);
}

export const clipFailure = failure;

/** How long a watch capture waits for a place before saving without one. */
export const WATCH_LOCATION_TIMEOUT_MS = 3000;

/**
 * The place for a watch capture: `read` (permission-gated, never prompts) raced
 * against a short timeout. Any failure or a slow fix is `null`, so the capture
 * is saved with no place rather than delayed or lost.
 */
export async function placeForCapture<T>(
  read: () => Promise<T | null>,
  timeoutMs: number = WATCH_LOCATION_TIMEOUT_MS,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read().catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The day the wearer spoke or tapped; this phone's today only for an older watch. */
export function captureDay(where: WatchWhenWhere, today: string): string {
  return where.on ?? today;
}

/**
 * Where the wearer was. The phone's own fix is only a fallback (an older watch, or
 * no fix on the wrist): a capture queued while the phone was elsewhere must not
 * take the phone's position at arrival.
 */
export async function captureWhere(
  where: WatchWhenWhere,
  readPhone: () => Promise<ExpenseLocation | null>,
): Promise<ExpenseLocation | null> {
  if (where.lat !== undefined && where.lng !== undefined) {
    return { lat: where.lat, lng: where.lng, name: null };
  }
  return placeForCapture(readPhone);
}

/** The most a clip may take to process before the watch is told it failed. */
export const CLIP_TIMEOUT_MS = 90_000;

/** `work`, or `fallback` if it has not settled within `ms` (a throw still throws). */
export async function withTimeout<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
