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

import type { AskCard } from './types';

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
 * A refusal that means "nothing to pay with": the new 402 ASK_NO_CREDITS, or
 * the old server's Pro-only refusal (same card, so a phone ahead of its server
 * still offers the way forward). The card carries the question to re-run.
 */
export function topupCard(
  result: AskResult,
  question: string,
  credits: CreditsStatus | null | undefined,
): AskCard | null {
  if (result.kind !== 'noCredits' && result.kind !== 'paid') return null;
  const perAd = (result.kind === 'noCredits' ? result.perAd : null) ?? credits?.perAd ?? 0;
  return { kind: 'topup', question, perAd };
}

/** After an ad: run the pending question again only when credits actually landed. */
export function shouldRerun(outcome: string): boolean {
  return outcome === 'credited';
}
