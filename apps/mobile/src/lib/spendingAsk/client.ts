/**
 * The call to `spending-ask`. The request is the question and a date range; the
 * server reads the person's own ledger and sends a digest to the model. The reply
 * is checked here before anything is drawn: the app does not trust an amount
 * because the server sent it.
 */

import { parseAskLinks, type AskLink } from '@/lib/ask/links';
import type { StatementDigest } from '@/lib/ask/statementDigest';
import { backend } from '@/lib/backend';

export interface AskFact {
  label: string;
  amountMinor: string;
  currency: string;
}
export interface AskSubscription {
  merchant: string;
  amountMinor: string;
  currency: string;
  cadence: 'monthly' | 'weekly' | 'yearly';
  lastDate: string;
}
export interface AskAnswer {
  answer: string;
  facts: AskFact[];
  subscriptions: AskSubscription[];
  /** Where to look next, from a closed list; unknown targets are already dropped. */
  links?: AskLink[];
}
/** Who paid for an answer: the Pro allowance or the credit wallet. */
export type AskCharge =
  | { source: 'plan'; used: number | null; limit: number | null }
  | { source: 'credits'; creditsLeft: number | null };
export type AskResult =
  | { kind: 'ok'; answer: AskAnswer; charge: AskCharge | null }
  /** Out of credits (402 ASK_NO_CREDITS): what is left, the price, what an ad gives. */
  | { kind: 'noCredits'; credits: number; cost: number; perAd: number | null }
  /** The old server's "Pro only" refusal; the chat treats it as no credits. */
  | { kind: 'paid' }
  | { kind: 'quota'; used: number; limit: number }
  | { kind: 'rate' }
  /** 503: down, or the feature is off for this account (SPENDING_ASK_OFF). Never an ad or upsell. */
  | { kind: 'unavailable' }
  /**
   * 409 EVENT_USED: this question's id was already spent. Ask again with a new
   * id, and only when the person asks again (never automatically).
   */
  | { kind: 'eventUsed' }
  | { kind: 'error' };

/** Internal: a 503 the server reconciled; the same call is retried once with the same id. */
type Refusal = AskResult | { kind: 'retrySameEvent' };

const MINOR = /^-?\d{1,18}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CODE = /^[A-Z]{3}$/;

/** Keeps only well-formed rows; null when the reply is not an answer at all. */
export function parseAskAnswer(data: unknown): AskAnswer | null {
  const d = data as { answer?: unknown; facts?: unknown; subscriptions?: unknown } | null;
  if (!d || typeof d.answer !== 'string' || d.answer.trim() === '') return null;
  const facts = (Array.isArray(d.facts) ? d.facts : []).flatMap((f): AskFact[] => {
    const r = f as Partial<AskFact>;
    return typeof r.label === 'string' &&
      typeof r.amountMinor === 'string' &&
      MINOR.test(r.amountMinor) &&
      typeof r.currency === 'string' &&
      CODE.test(r.currency)
      ? [{ label: r.label, amountMinor: r.amountMinor, currency: r.currency }]
      : [];
  });
  const subscriptions = (Array.isArray(d.subscriptions) ? d.subscriptions : []).flatMap(
    (s): AskSubscription[] => {
      const r = s as Partial<AskSubscription>;
      return typeof r.merchant === 'string' &&
        typeof r.amountMinor === 'string' &&
        /^\d{1,18}$/.test(r.amountMinor) &&
        typeof r.currency === 'string' &&
        CODE.test(r.currency) &&
        (r.cadence === 'monthly' || r.cadence === 'weekly' || r.cadence === 'yearly') &&
        typeof r.lastDate === 'string' &&
        DAY.test(r.lastDate)
        ? [
            {
              merchant: r.merchant,
              amountMinor: r.amountMinor,
              currency: r.currency,
              cadence: r.cadence,
              lastDate: r.lastDate,
            },
          ]
        : [];
    },
  );
  return {
    answer: d.answer.trim(),
    facts,
    subscriptions,
    links: parseAskLinks((d as { links?: unknown }).links),
  };
}

const count = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;

/** The `charge` a success carries; null on an old server or a malformed one. */
export function parseAskCharge(raw: unknown): AskCharge | null {
  const c = raw as {
    source?: unknown;
    used?: unknown;
    limit?: unknown;
    creditsLeft?: unknown;
  } | null;
  if (!c || typeof c !== 'object') return null;
  if (c.source === 'plan') return { source: 'plan', used: count(c.used), limit: count(c.limit) };
  if (c.source === 'credits') return { source: 'credits', creditsLeft: count(c.creditsLeft) };
  return null;
}

/** Reads a refusal by its status and code only; the body is never logged. */
export async function askRefusal(error: unknown): Promise<Refusal> {
  // Duck-typed, not `instanceof Response`: on React Native the functions client's
  // response is not the global Response class, so the check failed and every
  // refusal (Pro, quota, rate) fell through to the generic error.
  const response = (error as { context?: unknown })?.context as Response | undefined;
  if (
    response &&
    typeof response.status === 'number' &&
    typeof (response as { clone?: unknown }).clone === 'function'
  ) {
    const body = (await response
      .clone()
      .json()
      .catch(() => null)) as {
      code?: unknown;
      used?: unknown;
      limit?: unknown;
      credits?: unknown;
      cost?: unknown;
      perAd?: unknown;
      retryWithSameEventId?: unknown;
    } | null;
    const code = typeof body?.code === 'string' ? body.code : '';
    if (code === 'ASK_NO_CREDITS') {
      return {
        kind: 'noCredits',
        credits: count(body?.credits) ?? 0,
        cost: count(body?.cost) || 1,
        perAd: count(body?.perAd),
      };
    }
    if (response.status === 402 || code === 'SPENDING_ASK_PAID') return { kind: 'paid' };
    if (code === 'SPENDING_ASK_QUOTA_REACHED') {
      return { kind: 'quota', used: Number(body?.used ?? 0), limit: Number(body?.limit ?? 0) };
    }
    if (response.status === 429) return { kind: 'rate' };
    if (response.status === 409 || code === 'EVENT_USED') return { kind: 'eventUsed' };
    if (response.status === 503) {
      // The charge call failed and was reconciled: the same id again is charged at most once.
      if (body?.retryWithSameEventId === true && code !== 'SPENDING_ASK_OFF')
        return { kind: 'retrySameEvent' };
      return { kind: 'unavailable' };
    }
  }
  return { kind: 'error' };
}

export async function callSpendingAsk(request: {
  question: string;
  from: string;
  to: string;
  currency?: string;
  /** A household's group id: the server checks membership and reads the group's shared spend. */
  space?: string;
  /** One random id per question: the server charges it once, however often it is retried. */
  eventId?: string;
  /** The statement attached to the chat, as its digest. */
  attachment?: StatementDigest;
}): Promise<AskResult> {
  // A reconciled 503 is retried once with the very same request (same eventId), never more.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await backend.functions.invoke('spending-ask', {
        body: request,
        timeout: 60_000,
      });
      if (error) {
        const refusal = await askRefusal(error);
        if (refusal.kind !== 'retrySameEvent') return refusal;
        if (!request.eventId) return { kind: 'unavailable' };
        continue;
      }
      const answer = parseAskAnswer(data);
      return answer
        ? { kind: 'ok', answer, charge: parseAskCharge((data as { charge?: unknown }).charge) }
        : { kind: 'error' };
    } catch {
      return { kind: 'error' };
    }
  }
  return { kind: 'unavailable' };
}
