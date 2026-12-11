/**
 * Why bringing your history from another app is worth it, and the once-ever
 * switcher bonus.
 *
 * `SwitcherBenefitsCard` goes before an import starts: each line names a Waves
 * feature that exists today (Ask Waves, Spending and recaps, Subscriptions,
 * Budgets, groups), plus the bonus for a signed-in account that has not had it.
 * `SwitcherSummary` goes on the import's summary: the bonus as the server
 * answered it, and a short list of places to try the history out.
 *
 * The bonus itself is the server's decision (`lib/switcherBonus`). Every
 * refusal, and being offline, stays quiet here: the summary shows the grant when
 * there is one, a line saying it is on its way while the entries sync, and
 * nothing otherwise.
 */

import { useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import { View } from 'react-native';

import { Button, iconSize, Row, Text, useTheme } from '@waves/ui';

import { ListCard, ListItem, StandardCard } from '@/components/standard';
import { plural, useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { openPlanning } from '@/lib/openPlanning';
import { useSync } from '@/sync';
import {
  claimSwitcherBonus,
  retryPendingSwitcherBonus,
  switcherBonusSettled,
  type SwitcherBonusOutcome,
} from '@/lib/switcherBonus';

type IconName = keyof typeof Ionicons.glyphMap;

/** Ask again while the summary is open, for entries still syncing. */
const RETRY_AFTER_MS = [20_000, 60_000];
/** How long the first ask waits for the queue to send the import. */
const FLUSH_WAIT_MS = 15_000;

export function SwitcherBenefitsCard({
  ownerId,
  isGuest,
  granted = false,
}: {
  ownerId: string;
  isGuest: boolean;
  /** A retry has just paid the bonus on this screen: stop offering it. */
  granted?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.switcher;
  // Offline, the server cannot be asked; promising the bonus then would be a guess.
  const offline = useSync().status === 'offline';
  const [settled, setSettled] = useState(true);

  useEffect(() => {
    if (isGuest || !ownerId) return;
    let live = true;
    void switcherBonusSettled(ownerId).then((value) => {
      if (live) setSettled(value);
    });
    return () => {
      live = false;
    };
  }, [ownerId, isGuest, granted]);
  const bonusOpen = !isGuest && !!ownerId && !granted && !offline && !settled;

  const lines: (readonly [IconName, string])[] = [
    ['chatbubble-ellipses-outline', s.benefitAsk],
    ['bar-chart-outline', s.benefitMonths],
    ['repeat-outline', s.benefitRepeats],
    ['pie-chart-outline', s.benefitBudgets],
    ['people-outline', s.benefitSplit],
  ];

  return (
    <StandardCard style={{ gap: theme.spacing.sm }}>
      <Text variant="subheading" accessibilityRole="header">
        {s.benefitsTitle}
      </Text>
      {lines.map(([icon, text]) => (
        <Row key={icon} style={{ gap: theme.spacing.sm, alignItems: 'flex-start' }}>
          <Ionicons
            name={icon}
            size={iconSize.sm}
            color={theme.color.brand}
            style={{ marginTop: 2 }}
          />
          <Text variant="body" style={{ flex: 1, color: theme.color.text }}>
            {text}
          </Text>
        </Row>
      ))}
      {bonusOpen ? (
        <Row style={{ gap: theme.spacing.sm, alignItems: 'flex-start' }}>
          <Ionicons
            name="gift-outline"
            size={iconSize.sm}
            color={theme.color.positive}
            style={{ marginTop: 2 }}
          />
          <Text variant="body" style={{ flex: 1, color: theme.color.text }}>
            {s.bonusPromise}
          </Text>
        </Row>
      ) : null}
    </StandardCard>
  );
}

/**
 * Ask for the bonus once the import's entries have had a chance to send, then
 * again a little later while they sync. `imported` is the entries the import
 * added or found already there.
 */
function useSwitcherBonusClaim(
  ownerId: string,
  isGuest: boolean,
  imported: number,
  flush: () => Promise<void>,
): SwitcherBonusOutcome | null {
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState<SwitcherBonusOutcome | null>(null);
  const busy = useRef(false);
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(() => {
    if (isGuest || !ownerId || imported <= 0) return;
    let live = true;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const ask = async (): Promise<void> => {
      if (busy.current || !live) return;
      busy.current = true;
      try {
        const next = await claimSwitcherBonus(ownerId, imported);
        // The wallet is refreshed even if the summary has closed: Ask may already
        // show the old balance, and a granted claim leaves nothing to retry.
        if (next.kind === 'granted') {
          void queryClient.invalidateQueries({ queryKey: ['credits'] });
        }
        if (live) setOutcome(next);
      } finally {
        busy.current = false;
      }
    };

    void (async () => {
      // Give the queue a moment to send the import; the server counts only what arrived.
      await Promise.race([
        flushRef.current().catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, FLUSH_WAIT_MS)),
      ]);
      await ask();
      if (!live) return;
      for (const delay of RETRY_AFTER_MS) {
        timers.push(
          setTimeout(() => {
            void (async () => {
              const pending = await retryPendingSwitcherBonus(ownerId);
              if (pending?.kind === 'granted') {
                void queryClient.invalidateQueries({ queryKey: ['credits'] });
              }
              if (live && pending) setOutcome(pending);
            })();
          }, delay),
        );
      }
    })();

    return () => {
      live = false;
      for (const timer of timers) clearTimeout(timer);
    };
  }, [ownerId, isGuest, imported, queryClient]);

  return outcome;
}

/**
 * Retry a claim left pending by an earlier import (offline, or still syncing),
 * quietly. For screens other than the summary: the import screen and Ask Waves.
 */
export function useSwitcherBonusRetry(ownerId: string | null, isGuest: boolean): number | null {
  const queryClient = useQueryClient();
  const [granted, setGranted] = useState<number | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!ownerId || isGuest || busy.current) return;
    let live = true;
    busy.current = true;
    void retryPendingSwitcherBonus(ownerId)
      .then((outcome) => {
        if (outcome?.kind !== 'granted') return;
        void queryClient.invalidateQueries({ queryKey: ['credits'] });
        if (live) setGranted(outcome.questions);
      })
      .finally(() => {
        busy.current = false;
      });
    return () => {
      live = false;
    };
  }, [ownerId, isGuest, queryClient]);

  return granted;
}

export function SwitcherBonusGranted({ questions }: { questions: number }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.switcher;
  return (
    <StandardCard style={{ gap: theme.spacing.md }}>
      <Row style={{ gap: theme.spacing.sm, alignItems: 'flex-start' }}>
        <Ionicons
          name="gift-outline"
          size={iconSize.md}
          color={theme.color.positive}
          style={{ marginTop: 2 }}
        />
        <Text
          variant="body"
          style={{ flex: 1, color: theme.color.text }}
          accessibilityLiveRegion="polite"
        >
          {plural(locale, questions, s.bonusGranted)}
        </Text>
      </Row>
      <Button
        label={s.bonusAskNow}
        variant="secondary"
        fullWidth
        onPress={() => router.push('/personal/ask')}
      />
    </StandardCard>
  );
}

export function SwitcherSummary({
  ownerId,
  isGuest,
  imported,
  flush,
}: {
  ownerId: string;
  isGuest: boolean;
  imported: number;
  flush: () => Promise<void>;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.switcher;
  const outcome = useSwitcherBonusClaim(ownerId, isGuest, imported, flush);

  const push = (href: Href) => () => router.push(href);
  // Budgets is a Planning segment: it goes through openPlanning, like every other link to it.
  const next: (readonly [IconName, string, () => void])[] = [
    ['chatbubble-ellipses-outline', s.nextAsk, push('/personal/ask')],
    ['bar-chart-outline', s.nextSpending, push('/personal/spending')],
    ['repeat-outline', s.nextSubscriptions, push('/personal/subscriptions')],
    ['pie-chart-outline', s.nextBudgets, () => openPlanning('budgets')],
  ];

  return (
    <View style={{ gap: theme.spacing.md }}>
      {outcome?.kind === 'granted' ? <SwitcherBonusGranted questions={outcome.questions} /> : null}
      {outcome?.kind === 'pending' && outcome.syncing ? (
        <Text variant="caption" style={{ color: theme.color.textMuted }}>
          {s.bonusPending}
        </Text>
      ) : null}
      {imported > 0 ? (
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="subheading" accessibilityRole="header">
            {s.nextTitle}
          </Text>
          <ListCard>
            {next.map(([icon, title, go], index) => (
              <ListItem
                key={title}
                divider={index > 0}
                leading={<Ionicons name={icon} size={iconSize.md} color={theme.color.brand} />}
                title={title}
                chevron
                accessibilityRole="button"
                onPress={go}
              />
            ))}
          </ListCard>
        </View>
      ) : null}
    </View>
  );
}
