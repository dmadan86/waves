/**
 * Home's "Spent this month" card: the month's spend, how it moved against last
 * month, a budget ring (only when an overall budget exists) and the top
 * categories. Opens the Personal money tab, like the My money tile.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import {
  resolveCategory,
  type CurrencyCode,
  type PersonalBudget,
  type PersonalTxn,
} from '@waves/core';
import { iconSize, Row, Skeleton, Text, useTheme } from '@waves/ui';

import { builtinCategoryLabel, CategoryBadge } from '@/components/Category';
import { StandardCard } from '@/components/standard';
import { fill, useStrings } from '@/i18n';
import { useRollingAmount } from '@/lib/anim';
import { plainAmount } from '@/lib/homeToday';
import { homeSpending } from '@/lib/homeSpending';
import { switchTab } from '@/lib/navigation';
import { BALANCE_MASK } from '@/components/home/ScenicBalanceCard';

const RING = 64;
const STROKE = 7;

/** The big figure, with its own rolling hook so each animation frame re-renders only this label. */
function SpentFigure({
  spent,
  currency,
  hidden,
  locale,
}: {
  spent: bigint;
  currency: string;
  hidden: boolean;
  locale: string;
}) {
  const rolled = useRollingAmount(spent, currency);
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      style={{ fontSize: 28, lineHeight: 34, fontWeight: '800' }}
    >
      {hidden ? BALANCE_MASK : plainAmount(rolled < 0n ? -rolled : rolled, currency, locale)}
    </Text>
  );
}

export function HomeSpendingCard({
  txns,
  budgets,
  month,
  currency,
  spent,
  hidden,
  locale,
  loading = false,
}: {
  txns: readonly PersonalTxn[];
  budgets: readonly PersonalBudget[];
  month: string;
  currency: string;
  spent: bigint;
  hidden: boolean;
  locale: string;
  /** The ledger is not read yet: placeholder, never a made-up figure. */
  loading?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = homeSpending(txns, budgets, month, currency as CurrencyCode);
  const show = (n: bigint): string =>
    hidden ? BALANCE_MASK : plainAmount(n < 0n ? -n : n, currency, locale);
  const less = s.delta !== null && s.delta < 0n;
  const deltaColor = less ? theme.color.incomeText : theme.color.negative;
  const r = (RING - STROKE) / 2;
  const c = 2 * Math.PI * r;
  const over = (s.budget?.over ?? 0n) > 0n;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t.homeToday.spentMonth}, ${show(spent)}`}
      onPress={() => switchTab('/(tabs)/me')}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <StandardCard style={{ gap: theme.spacing.md }}>
        <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {t.homeToday.spentMonth}
            </Text>
            {loading ? (
              <View style={{ height: 34, justifyContent: 'center' }}>
                <Skeleton width={120} height={26} />
              </View>
            ) : (
              <SpentFigure spent={spent} currency={currency} hidden={hidden} locale={locale} />
            )}
            {loading ? null : s.delta !== null && s.delta !== 0n ? (
              <Row style={{ alignItems: 'center', gap: 4 }}>
                <Ionicons
                  name={less ? 'arrow-down' : 'arrow-up'}
                  size={iconSize.sm}
                  color={deltaColor}
                />
                <Text
                  variant="caption"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={{ color: deltaColor, flexShrink: 1 }}
                >
                  {fill(less ? t.personal.spentLessThanLast : t.personal.spentMoreThanLast, {
                    amount: show(s.delta),
                  })}
                </Text>
              </Row>
            ) : null}
          </View>
          {!loading && s.budget ? (
            <View
              style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}
            >
              <Svg
                width={RING}
                height={RING}
                style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}
              >
                <Circle
                  cx={RING / 2}
                  cy={RING / 2}
                  r={r}
                  stroke={theme.color.brandSoft}
                  strokeWidth={STROKE}
                  fill="none"
                />
                <Circle
                  cx={RING / 2}
                  cy={RING / 2}
                  r={r}
                  stroke={over ? theme.color.negative : theme.color.brand}
                  strokeWidth={STROKE}
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={`${c * Math.min(1, s.budget.percent / 100)} ${c}`}
                />
              </Svg>
              {/* Over budget shows the real share (e.g. 376%) in red, not a bare "!". */}
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
                style={{
                  fontSize: 16,
                  lineHeight: 20,
                  fontWeight: '800',
                  maxWidth: RING - STROKE * 2 - 4,
                  ...(over ? { color: theme.color.negativeText } : null),
                }}
              >
                {/* Hidden amounts hide the share too: with a known budget it gives the spend away. */}
                {hidden ? '••' : `${s.budget.percent}%`}
              </Text>
            </View>
          ) : null}
          <Ionicons name="chevron-forward" size={iconSize.sm} color={theme.color.textMuted} />
        </Row>
        {s.budget ? (
          <Text
            variant="caption"
            tone={over ? undefined : 'muted'}
            numberOfLines={1}
            style={{
              marginTop: -theme.spacing.sm,
              ...(over ? { color: theme.color.negativeText, fontWeight: '700' as const } : null),
            }}
          >
            {over
              ? `${fill(t.personal.overBudgetAmount, { amount: show(s.budget.over) })} · ${fill(t.personal.dash.budgetOf, { limit: show(s.budget.limit) })}`
              : fill(t.personal.dash.budgetOf, { limit: show(s.budget.limit) })}
          </Text>
        ) : null}
        {s.top.length > 0 ? (
          <Row style={{ gap: theme.spacing.xs }}>
            {s.top.map((row) => {
              const label = builtinCategoryLabel(t, resolveCategory(row.category, null));
              return (
                <View
                  key={row.category ?? 'none'}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    padding: 6,
                    borderRadius: theme.radius.md,
                    backgroundColor: theme.color.surfaceMuted,
                  }}
                >
                  <CategoryBadge category={row.category} meta={null} size={22} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="micro" numberOfLines={1} style={{ fontWeight: '600' }}>
                      {label}
                    </Text>
                    <Text
                      variant="micro"
                      tone="muted"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                    >
                      {show(row.spent)}
                    </Text>
                  </View>
                </View>
              );
            })}
            {s.more ? (
              <View
                style={{
                  flex: 0.7,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.color.surfaceMuted,
                }}
              >
                <Text variant="micro" tone="muted" numberOfLines={1}>
                  {t.group.more}
                </Text>
              </View>
            ) : null}
          </Row>
        ) : null}
      </StandardCard>
    </Pressable>
  );
}
