/**
 * One "ask about my spending" flow for the Ask screen and the Home card: plan check, the AI
 * consent sheet, the `spending-ask` call, and its refusals worded for the person. A single
 * shot: a new ask replaces the old state.
 */

import { useRef, useState } from 'react';

import { router } from '@/lib/navigation';
import { fill, useStrings } from '@/i18n';
import { ensureAiConsent } from '@/lib/aiConsent';
import { useViewerId } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { callSpendingAsk, type AskAnswer } from '@/lib/spendingAsk/client';
import { useEntitlement } from '@/lib/useEntitlement';
import type { Tile } from '@/lib/askDisplay';

export type AskState =
  | { name: 'idle' }
  | { name: 'asking'; question: string }
  | { name: 'answered'; question: string; answer: AskAnswer }
  | { name: 'error'; message: string; declined?: boolean };

/** This month so far, or the month that just ended in its first week (little spend yet). */
export function defaultAskRange(
  todayNow: string,
  period?: 'this' | 'last',
): { from: string; to: string } {
  const monthStart = `${todayNow.slice(0, 7)}-01`;
  const prevEnd = new Date(Date.parse(`${monthStart}T00:00:00Z`) - 864e5)
    .toISOString()
    .slice(0, 10);
  const last = (period ?? (Number(todayNow.slice(8, 10)) <= 7 ? 'last' : 'this')) === 'last';
  return last
    ? { from: `${prevEnd.slice(0, 7)}-01`, to: prevEnd }
    : { from: monthStart, to: todayNow };
}

export function useSpendingAsk(space?: string) {
  const { t } = useStrings();
  const s = t.spendingAsk;
  const { isPaid } = useEntitlement();
  const viewerId = useViewerId();
  const dc = useDefaultCurrency();
  const [state, setState] = useState<AskState>({ name: 'idle' });
  const [consentOpen, setConsentOpen] = useState(false);
  const consentAnswer = useRef<((yes: boolean) => void) | null>(null);
  // The consent question is a bottom sheet, handed to ensureAiConsent as its `confirm`.
  const confirm = (): Promise<boolean> =>
    new Promise((resolve) => {
      consentAnswer.current = resolve;
      setConsentOpen(true);
    });
  const answerConsent = (yes: boolean): void => {
    setConsentOpen(false);
    consentAnswer.current?.(yes);
    consentAnswer.current = null;
  };

  const ask = async (rawQuestion: string, range: { from: string; to: string }): Promise<void> => {
    const question = rawQuestion.trim();
    if (!question || state.name === 'asking') return;
    if (!isPaid) {
      router.push('/settings/upgrade');
      return;
    }
    // No consent, no call: nothing leaves the phone until the person allows it.
    if (!(await ensureAiConsent(viewerId, confirm, t))) {
      setState({ name: 'error', message: t.spacePrivacy.aiDeclined, declined: true });
      return;
    }
    setState({ name: 'asking', question });
    const result = await callSpendingAsk({
      question,
      ...range,
      ...(space ? { space } : { currency: dc }),
    });
    if (result.kind === 'ok') {
      setState({ name: 'answered', question, answer: result.answer });
    } else if (result.kind === 'paid' || result.kind === 'noCredits') {
      router.push('/settings/upgrade');
      setState({ name: 'idle' });
    } else {
      setState({
        name: 'error',
        message:
          result.kind === 'quota'
            ? fill(s.quota, { limit: result.limit })
            : result.kind === 'rate'
              ? s.rate
              : result.kind === 'unavailable'
                ? s.unavailable
                : s.failed,
      });
    }
  };

  return {
    state,
    ask,
    reset: () => setState({ name: 'idle' }),
    isPaid,
    consent: {
      visible: consentOpen,
      onAllow: () => answerConsent(true),
      onNotNow: () => answerConsent(false),
    },
  };
}

/** The caption for one fact tile. */
export function askTileLabel(
  s: {
    tileSpent: string;
    tilePrevious: string;
    tileChange: string;
    tileCategory: string;
    tileMerchant: string;
  },
  tile: Tile,
): string {
  return tile.kind === 'spent'
    ? s.tileSpent
    : tile.kind === 'previous'
      ? s.tilePrevious
      : tile.kind === 'change'
        ? s.tileChange
        : tile.kind === 'category'
          ? fill(s.tileCategory, { name: tile.name ?? '' })
          : s.tileMerchant;
}
