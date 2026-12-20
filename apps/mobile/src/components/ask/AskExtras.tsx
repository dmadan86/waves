/**
 * The Ask v2 parts of an answer card, kept apart from AskAnswerCard so the
 * card's list rendering can change without touching these: the top-up card
 * (out of credits), the export card (share the file again), and the "Go"
 * buttons a model answer suggests. Presentational: taps go back to the chat.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { Button, directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

import { fill, useStrings } from '@/i18n';
import { linkButtons, PLANNING_PREFIX, type AskLink } from '@/lib/ask/links';
import type { AskCard } from '@/lib/ask/types';
import { router } from '@/lib/navigation';
import { openPlanning, PLANNING_ROUTE, type PlanningSegment } from '@/lib/openPlanning';

/**
 * Open a screen an answer points at. Recurring, Budgets and Loans (named
 * `planning:<segment>` by the cards, or by their route in an older stored
 * answer) land on the Planning tab as every link to them does; anything else
 * is a push.
 */
export function openAskRoute(pathname: string, params: Record<string, string> = {}): void {
  const segment = (Object.keys(PLANNING_ROUTE) as PlanningSegment[]).find(
    (key) => pathname === `${PLANNING_PREFIX}${key}` || PLANNING_ROUTE[key] === pathname,
  );
  if (segment) openPlanning(segment, params);
  else router.push({ pathname, params } as never);
}

export function TopupBody({
  card,
  busy,
  onWatchAd,
}: {
  card: Extract<AskCard, { kind: 'topup' }>;
  busy: boolean;
  onWatchAd?: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askV2;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
        <Ionicons name="flash-outline" size={iconSize.md} color={theme.color.brand} />
        <Text style={{ fontWeight: '700', flex: 1 }}>{s.topupTitle}</Text>
      </Row>
      <Text tone="muted">
        {card.done
          ? s.topupDone
          : card.retry
            ? s.topupRetryBody
            : card.rerun
              ? s.topupMoreBody
              : s.topupBody}
      </Text>
      {card.done ? null : card.retry ? (
        // Credits already landed: run it again, no second ad.
        <Button label={s.topupRetry} size="sm" disabled={busy || !onWatchAd} onPress={onWatchAd} />
      ) : (
        <>
          <Button
            label={card.perAd > 0 ? fill(s.topupWatch, { n: card.perAd }) : s.topupWatchPlain}
            size="sm"
            disabled={busy || !onWatchAd}
            onPress={onWatchAd}
          />
          <Button
            label={s.topupPro}
            variant="secondary"
            size="sm"
            onPress={() => router.push('/settings/upgrade')}
          />
        </>
      )}
    </View>
  );
}

export function CreditsBody({
  card,
  busy,
  onAddCredits,
}: {
  card: Extract<AskCard, { kind: 'credits' }>;
  busy: boolean;
  onAddCredits?: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askV2;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text tone="muted">
        {card.blocked
          ? card.plain
            ? t.askWaves.creditsBlockedPlain
            : s.creditsBlocked
          : card.level === 'zero'
            ? s.creditsZero
            : fill(s.creditsLow, { n: card.left })}
      </Text>
      <Button
        label={s.creditsAdd}
        size="sm"
        disabled={busy || !onAddCredits}
        onPress={onAddCredits}
      />
    </View>
  );
}

export function ExportBody({
  card,
  busy,
  onShareAgain,
}: {
  card: Extract<AskCard, { kind: 'export' }>;
  busy: boolean;
  onShareAgain?: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
        <Ionicons
          name={card.format === 'xlsx' ? 'grid-outline' : 'document-text-outline'}
          size={iconSize.md}
          color={theme.color.brand}
        />
        <Text style={{ fontWeight: '700', flex: 1 }}>{card.text}</Text>
      </Row>
      <Button
        label={t.askV2.exportShare}
        variant="secondary"
        size="sm"
        disabled={busy || !onShareAgain}
        onPress={onShareAgain}
      />
    </View>
  );
}

/** The model's suggested places, as Go buttons; targets this build cannot open are dropped. */
export function AnswerLinks({
  links,
  kids,
}: {
  links: readonly AskLink[] | undefined;
  kids: boolean;
}) {
  const theme = useTheme();
  const buttons = linkButtons(links ?? [], { kids });
  if (!buttons.length) return null;
  return (
    <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
      {buttons.map((link) => (
        <Button
          key={`${link.pathname}:${link.params.id ?? ''}`}
          label={link.label}
          variant="secondary"
          size="sm"
          icon={
            <Ionicons
              name={directionalIcon('arrow-forward')}
              size={iconSize.sm}
              color={theme.color.brand}
            />
          }
          onPress={() => openAskRoute(link.pathname, link.params)}
        />
      ))}
    </Row>
  );
}
