/**
 * What an advanced (model) answer will cost, said before it is asked, and what
 * to say after: the line under the composer, the low-balance nudge, and the
 * top-up card a 402 turns into. The server decides who pays (the Pro
 * allowance first, then credits); these only describe it. Pure.
 */

import { fill } from '@/i18n';
import type { AskV2Strings } from '@/i18n/askV2';
import { askCost, type CreditsStatus } from '@/lib/adCreditsPure';
import type { AskCharge, AskResult } from '@/lib/spendingAsk/client';

import type { AskCard, AskMessage } from './types';

/** A balance at or under this after a credits-paid answer earns the nudge. */
export const LOW_BALANCE = 1;

/** Pro allowance as last reported by the server (`charge` on an answer). */
export interface PlanUsage {
  used: number;
  limit: number;
}

/**
 * The line under the composer while the typed text would go to the model, or
 * null when it would not (the phone answers it, free). Pro with allowance left
 * reads "Included in Pro"; otherwise the credit price and the balance.
 */
export function costLine(
  willAskModel: boolean,
  ctx: {
    isPaid: boolean;
    usage: PlanUsage | null;
    credits: CreditsStatus | null | undefined;
    strings: AskV2Strings;
  },
): string | null {
  if (!willAskModel) return null;
  const s = ctx.strings;
  if (ctx.isPaid) {
    if (!ctx.usage) return s.costProPlain;
    const left = Math.max(0, ctx.usage.limit - ctx.usage.used);
    // A Pro person past the allowance pays in credits like everyone else.
    if (left > 0) return fill(s.costPro, { left, limit: ctx.usage.limit });
  }
  const wallet = ctx.credits;
  if (!wallet) return s.costUnknown;
  const cost = askCost(wallet);
  if (wallet.credits < cost) return fill(s.costEmpty, { cost });
  return cost === 1
    ? fill(s.costOne, { n: wallet.credits })
    : fill(s.costMany, { cost, n: wallet.credits });
}

/** The balance a credits-paid answer left, when low enough to say so; null otherwise. */
export function lowBalanceAfter(charge: AskCharge | null): number | null {
  if (!charge || charge.source !== 'credits' || charge.creditsLeft === null) return null;
  return charge.creditsLeft <= LOW_BALANCE ? charge.creditsLeft : null;
}

/** The Pro allowance a plan-paid answer reports, to keep the cost line honest. */
export function usageFrom(charge: AskCharge | null): PlanUsage | null {
  if (!charge || charge.source !== 'plan' || charge.used === null || charge.limit === null)
    return null;
  return { used: charge.used, limit: charge.limit };
}

/**
 * The card for a refusal, or null when it is not one of these two:
 * - 402 ASK_NO_CREDITS: the top-up card (watch an ad, or get Pro). It carries
 *   the question and the event id it was first asked as, so the re-run after
 *   an ad happens once per question; `rerun` marks the card that answers the
 *   re-run itself (an ad there only adds credits).
 * - the old server's Pro-only refusal (402 SPENDING_ASK_PAID): the Pro upsell,
 *   no ad. An ad cannot buy what the server only sells to Pro, so offering one
 *   would loop: ad, re-run, refused, ad.
 */
export function topupCard(
  result: AskResult,
  question: string,
  ctx: {
    credits: CreditsStatus | null | undefined;
    strings: AskV2Strings;
    eventId?: string;
    rerun?: boolean;
  },
): AskCard | null {
  if (result.kind === 'paid')
    return {
      kind: 'upsell',
      text: ctx.strings.proOnlyTitle,
      body: ctx.strings.proOnlyBody,
      chips: [],
    };
  if (result.kind !== 'noCredits') return null;
  return {
    kind: 'topup',
    question,
    perAd: result.perAd ?? ctx.credits?.perAd ?? 0,
    ...(ctx.eventId ? { eventId: ctx.eventId } : {}),
    ...(ctx.rerun ? { rerun: true } : {}),
  };
}

/** After an ad: run the pending question again only when credits actually landed. */
export function shouldRerun(outcome: string): boolean {
  return outcome === 'credited';
}

type TopupCard = Extract<AskCard, { kind: 'topup' }>;

/** Whether the question this card was asked as has had its one re-run already. */
export function rerunUsed(messages: readonly AskMessage[], eventId: string | undefined): boolean {
  if (!eventId) return false;
  return messages.some(
    (m) =>
      m.role === 'answer' &&
      m.card.kind === 'topup' &&
      m.card.eventId === eventId &&
      (m.card.done === true || m.card.rerun === true || m.card.retry !== undefined),
  );
}

/**
 * What the card's button does now:
 * - `retry`: credits landed but the re-run did not come back; run it again, no ad.
 * - `rerun`: watch an ad, then run the question again (once per question).
 * - `credits`: watch an ad for credits only; this question had its re-run.
 * - `none`: the card is finished.
 */
export function topupNext(
  card: TopupCard,
  messages: readonly AskMessage[],
  inFlight: ReadonlySet<string> = new Set(),
): 'retry' | 'rerun' | 'credits' | 'none' {
  if (card.done) return 'none';
  if (card.retry) return 'retry';
  if (card.rerun) return 'credits';
  if (card.eventId && (inFlight.has(card.eventId) || rerunUsed(messages, card.eventId)))
    return 'credits';
  return 'rerun';
}

/**
 * Whether a re-run settled the card: an answer, or a refusal (which brings its
 * own card). A network error or a declined consent leaves it at "Try again".
 */
export function rerunSettled(kind: AskResult['kind'] | 'declined'): boolean {
  return kind === 'ok' || kind === 'noCredits' || kind === 'paid';
}
