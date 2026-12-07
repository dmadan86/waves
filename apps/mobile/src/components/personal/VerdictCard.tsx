/**
 * The top of Personal Home (and of a family or couple home): "Am I OK this month, and what should
 * I do?". At good coverage with income it shows the verdict, safe-to-spend today, the pace bar and
 * where the month ends; otherwise it shows only what is known and ONE step to fill the gap, so a
 * thin month is never presented as a confident verdict. One smart nudge sits under it.
 */

import { useEffect } from 'react';
import { I18nManager, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Button, iconSize, Row, Text, useTheme } from '@waves/ui';
import { type MonthVerdict } from '@waves/core';

import { StandardCard, ValueTick } from '@/components/standard';
import { MINUS } from '@/components/personal/TxnRow';
import { useWealthMoney } from '@/components/wealth/parts';
import { fill, plural, useStrings } from '@/i18n';
import { EASE_OUT } from '@/lib/anim';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { useReducedMotion } from '@/lib/reducedMotion';

const CHEVRON = I18nManager.isRTL ? '‹' : '›';

export interface VerdictActions {
  readonly addIncome: () => void;
  readonly addExpense: () => void;
  readonly sms: () => void;
  readonly statement: () => void;
  readonly group: (groupId: string) => void;
}

export function VerdictCard({
  verdict: v,
  currency,
  actions,
  breakdown,
  household = false,
}: {
  verdict: MonthVerdict;
  currency: string;
  actions: VerdictActions;
  /** A shared space puts "See breakdown" inside the card, as a pill at its top end. */
  breakdown?: { readonly open: boolean; readonly onToggle: () => void };
  /** A shared space's Home: one line and the two steps side by side, not the stacked offer. */
  household?: boolean;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.verdict;
  const fmt = useWealthMoney();
  const whole = (amount: bigint): string => fmt(amount, currency);
  const signed = (amount: bigint): string =>
    amount < 0n ? `${MINUS}${whole(-amount)}` : `+${whole(amount)}`;
  const full = v.status !== 'low';
  const monthEnd = dateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${v.monthEnd}T00:00:00Z`));

  const tone =
    v.status === 'onTrack'
      ? { text: theme.color.incomeText, bar: theme.color.positive }
      : v.status === 'heading'
        ? { text: theme.color.negativeText, bar: theme.color.warning }
        : v.status === 'over'
          ? { text: theme.color.negativeText, bar: theme.color.negative }
          : { text: theme.color.text, bar: theme.color.brand };

  const headline =
    v.status === 'onTrack'
      ? s.onTrack
      : v.status === 'heading'
        ? fill(s.heading, { amount: signed(v.projection ?? 0n), date: monthEnd })
        : v.status === 'over'
          ? fill(s.over, { amount: whole(-(v.left ?? 0n)) })
          : v.status === 'noIncome'
            ? s.noIncome
            : s.soFar;
  // The big figure: safe to spend with income; otherwise what was spent so far.
  const big = v.status === 'low' || v.status === 'noIncome' ? v.spent : (v.safeToday ?? 0n);
  const projectionLine =
    v.projection !== null ? fill(s.atThisPace, { amount: signed(v.projection) }) : null;

  const spoken = [
    headline,
    v.safeToday !== null ? `${s.safeToday}: ${fmt(big, currency)}` : fmt(big, currency),
    projectionLine,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <StandardCard style={{ gap: theme.spacing.sm }}>
      <Row style={{ alignItems: 'flex-start', gap: theme.spacing.sm }}>
        <View
          accessible
          accessibilityRole="summary"
          accessibilityLabel={spoken}
          style={{ flex: 1, minWidth: 0, gap: 2 }}
        >
          <Text variant="micro" tone="muted" style={{ fontWeight: '700' }}>
            {full ? s.thisMonth : s.soFar}
          </Text>
          {full ? (
            <Text
              variant="subheading"
              numberOfLines={2}
              style={{ fontWeight: '700', color: tone.text }}
            >
              {headline}
            </Text>
          ) : null}
          <ValueTick value={fmt(big, currency)}>
            <Text
              tabular
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ fontSize: 30, lineHeight: 36, fontWeight: '700' }}
            >
              {fmt(big, currency)}
            </Text>
          </ValueTick>
          {full && v.status !== 'noIncome' ? (
            <Text variant="caption" tone="muted">
              {s.safeToday}
            </Text>
          ) : null}
        </View>
        {breakdown ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: breakdown.open }}
            accessibilityLabel={breakdown.open ? s.hideBreakdown : s.seeBreakdown}
            onPress={breakdown.onToggle}
            hitSlop={8}
            style={({ pressed }) => ({
              flexShrink: 0,
              maxWidth: '50%',
              minHeight: 32,
              justifyContent: 'center',
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.pill,
              backgroundColor: theme.color.brandSoft,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text variant="caption" tone="brand" numberOfLines={1} style={{ fontWeight: '700' }}>
              {breakdown.open ? s.hideBreakdown : `${s.seeBreakdown} ${CHEVRON}`}
            </Text>
          </Pressable>
        ) : null}
      </Row>

      {full && v.pool !== null && v.paceLine !== null ? (
        <View style={{ gap: theme.spacing.xs }}>
          <PaceBar
            spent={v.spent}
            pool={v.pool}
            paceLine={v.paceLine}
            color={tone.bar}
            label={fill(t.verdict.a11yPace, {
              spent: fmt(v.spent, currency),
              line: fmt(v.paceLine, currency),
            })}
          />
          <Row style={{ justifyContent: 'space-between', gap: theme.spacing.sm }}>
            <Text variant="caption" tone="muted" style={{ flexShrink: 1 }}>
              {v.status === 'noIncome'
                ? fill(s.paceUsual, { spent: whole(v.spent), usual: whole(v.pool) })
                : fill(s.pace, { spent: whole(v.spent), pool: whole(v.pool) })}
            </Text>
          </Row>
          {projectionLine ? (
            <Text variant="caption" style={{ fontWeight: '600', color: tone.text }}>
              {projectionLine}
            </Text>
          ) : null}
        </View>
      ) : null}

      {!full && !household ? (
        <Text variant="subheading" style={{ fontWeight: '700' }}>
          {s.lowTitle}
        </Text>
      ) : null}
      {!full ? (
        <Text variant="caption" tone="muted">
          {household ? s.statementLine : s.lowLine}
        </Text>
      ) : null}

      {v.groups.slice(0, 3).map((g) => (
        <Pressable
          key={g.groupId}
          accessibilityRole="button"
          onPress={() => actions.group(g.groupId)}
          hitSlop={6}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, minHeight: 28 })}
        >
          <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Text variant="caption" numberOfLines={1} style={{ flex: 1 }}>
              {fill(s.groupShare, { group: g.groupName || t.misc.someone, amount: whole(g.share) })}
            </Text>
            <Text variant="caption" tone="muted">
              {CHEVRON}
            </Text>
          </Row>
        </Pressable>
      ))}

      {!full ? (
        <View style={{ gap: theme.spacing.sm }}>
          {household ? (
            // Side by side; at a large font scale or a long language they wrap to two rows.
            <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
              <Button
                label={s.uploadShort}
                size="sm"
                icon={
                  <Ionicons
                    name="share-outline"
                    size={iconSize.sm}
                    color={theme.color.onButtonPrimary}
                  />
                }
                onPress={actions.statement}
                style={{ flexGrow: 1, flexBasis: 140, paddingHorizontal: theme.spacing.md }}
              />
              <Button
                label={s.addExpenseShort}
                variant="secondary"
                size="sm"
                icon={<Ionicons name="add" size={iconSize.sm} color={theme.color.brand} />}
                onPress={actions.addExpense}
                style={{ flexGrow: 1, flexBasis: 140, paddingHorizontal: theme.spacing.md }}
              />
            </Row>
          ) : (
            <>
              <Button label={s.uploadStatement} fullWidth onPress={actions.statement} />
              <Button
                label={s.addExpense}
                variant="secondary"
                fullWidth
                onPress={actions.addExpense}
              />
            </>
          )}
          {v.smsLink ? (
            <Pressable
              accessibilityRole="link"
              onPress={actions.sms}
              hitSlop={8}
              style={{ minHeight: 32, justifyContent: 'center', alignSelf: 'flex-start' }}
            >
              <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
                {s.smsLink}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : v.status === 'noIncome' ? (
        <Button label={s.addIncome} variant="secondary" size="sm" onPress={actions.addIncome} />
      ) : null}
      {!full && v.entries > 0 ? (
        <Text variant="micro" tone="muted">
          {plural(locale, v.entries, s.basedOn)}
        </Text>
      ) : null}
    </StandardCard>
  );
}

/** Spent against the even-pace line: fills once on arrival (never under reduced motion). */
function PaceBar({
  spent,
  pool,
  paceLine,
  color,
  label,
}: {
  spent: bigint;
  pool: bigint;
  paceLine: bigint;
  color: string;
  label: string;
}) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const ratio = pool > 0n ? Math.min(1, Number((spent * 1000n) / pool) / 1000) : 1;
  const marker = pool > 0n ? Math.min(1, Number((paceLine * 1000n) / pool) / 1000) : 0;
  const width = useSharedValue(reduce ? ratio : 0);
  useEffect(() => {
    width.value = reduce ? ratio : withTiming(ratio, { duration: 400, easing: EASE_OUT });
  }, [ratio, reduce, width]);
  const fillStyle = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
      style={{ height: 10, justifyContent: 'center' }}
    >
      <View
        style={{
          height: 6,
          borderRadius: 3,
          overflow: 'hidden',
          backgroundColor: theme.color.border,
        }}
      >
        <Animated.View
          style={[{ height: 6, borderRadius: 3, backgroundColor: color }, fillStyle]}
        />
      </View>
      <View
        style={{
          position: 'absolute',
          start: `${marker * 100}%`,
          width: 2,
          height: 10,
          marginStart: -1,
          borderRadius: 1,
          backgroundColor: theme.color.text,
        }}
      />
    </View>
  );
}

/** The one nudge: a plain sentence, one action, "Not now" for the day. */
export function VerdictNudge({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  const theme = useTheme();
  const { t } = useStrings();
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(180)}>
      <Row
        style={{
          alignItems: 'center',
          gap: theme.spacing.md,
          backgroundColor: theme.color.brandSoft,
          borderRadius: theme.radius.md,
          padding: theme.spacing.md,
        }}
      >
        <Text variant="body" style={{ flex: 1, minWidth: 0, fontWeight: '600' }}>
          {text}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t.verdict.notNow}, ${text}`}
          onPress={onDismiss}
          hitSlop={10}
          style={({ pressed }) => ({
            opacity: pressed ? 0.5 : 1,
            minHeight: 36,
            justifyContent: 'center',
          })}
        >
          <Text variant="body" tone="brand" style={{ fontWeight: '600' }}>
            {t.verdict.notNow}
          </Text>
        </Pressable>
      </Row>
    </Animated.View>
  );
}
