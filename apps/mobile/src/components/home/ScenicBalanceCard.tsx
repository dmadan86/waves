/**
 * The dashboard's balance card: a frosted glass card that rides up over the
 * bottom of the hero's scene, carrying where you stand and the two sides that make it up.
 *
 *   Total you owe
 *   ₹1,13,689.50
 *   ↑ You lent                  |  ↓ You owe
 *   ₹42,350.00                  |  ₹1,56,039.50
 *   Across 4 groups             |  Across 6 groups
 *
 * The quick actions ride along its foot as a strip (`footer`).
 *
 * The eye masks every figure on the dashboard, not just this card's.
 *
 * All in the primary currency — there is no total across currencies (ADR-004).
 */

import { type ReactNode, type RefObject, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { iconSize, Row, Skeleton, Text, useTheme } from '@waves/ui';

import { plural, useStrings } from '@/i18n';
import { SplitMoney } from '@/components/SplitMoney';
import { BalanceSide, type CurrencyChip } from '@/components/home/BalanceSide';
import { GlassSurface } from '@/components/home/GlassSurface';
import { ValueTick } from '@/components/standard';

/** What stands in for a figure while the eye is shut — shared with the rows. */
export const BALANCE_MASK = '••••••';

export function HomeBalanceCard({
  net,
  owed,
  owing,
  owedGroups,
  owingGroups,
  currency,
  locale,
  hidden,
  onToggleHide,
  settling,
  loading,
  footer,
  blurTarget,
  catchUp,
  label: labelOverride,
  amountText,
  labelAccessory,
  sides,
  extra,
  owedChips,
  owingChips,
  owedDetail,
  owingDetail,
  hideFigure = false,
  joinBelow = false,
}: {
  net: bigint;
  /** Everything owed to you, and everything you owe, before the net. */
  owed: bigint;
  owing: bigint;
  /** How many groups each side comes from. */
  owedGroups: number;
  owingGroups: number;
  currency: string;
  locale: string;
  hidden: boolean;
  onToggleHide: () => void;
  /** The figure is the local one and this session's first sync has not landed. */
  settling: boolean;
  /** Nothing to show yet: bars stand in for the figures. */
  loading: boolean;
  /** Drawn along the card's foot, edge to edge — the quick actions. */
  footer?: ReactNode;
  /** What the glass blurs on Android — the hero's scene, wrapped in a
   *  `BlurTargetView`. iOS blurs whatever is behind it without being told. */
  blurTarget?: RefObject<View | null>;
  /** First sync still handing over groups: say so instead of claiming a balance. */
  catchUp?: { total: number; loaded: number } | null;
  /** Other screens' headline wording ("You are owed", "This month"); Home's by default. */
  label?: string;
  /** A ready-made headline figure (masked here while hidden) in place of `net`. */
  amountText?: string;
  /** Drawn beside the label, e.g. a "pending" badge. */
  labelAccessory?: ReactNode;
  /** Replaces the lent / owe pair; `null` leaves it out. */
  sides?: ReactNode;
  /** Extra block between the figures and the footer. */
  extra?: ReactNode;
  /** The other currencies each side holds, drawn as "+ $24.64" chips as Friends does. */
  owedChips?: readonly CurrencyChip[];
  owingChips?: readonly CurrencyChip[];
  /** Override the side captions when the count represents people rather than groups. */
  owedDetail?: string;
  owingDetail?: string;
  /** No headline figure: the label row and `sides` carry the card (Home). */
  hideFigure?: boolean;
  /** A list continues right below: square the bottom so the two read as one card. */
  joinBelow?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const label =
    labelOverride ??
    (catchUp
      ? t.homeDash.downloadingGroups
          .replace('{loaded}', String(catchUp.loaded))
          .replace('{total}', String(catchUp.total))
      : net === 0n
        ? t.homeDash.totalSettled
        : net > 0n
          ? t.homeDash.totalOwed
          : t.homeDash.totalOwe);
  const figure = net < 0n ? -net : net;
  // A large font wraps the label to two lines: the row and the tab grow with it.
  const [labelRow, setLabelRow] = useState(28);

  return (
    <GlassSurface
      blurTarget={blurTarget}
      folderTab
      tabDepth={Math.max(34, labelRow + 6)}
      joinBelow={joinBelow}
    >
      <Row
        onLayout={({ nativeEvent }) => setLabelRow(nativeEvent.layout.height)}
        style={{
          minHeight: 28,
          width: catchUp || labelAccessory ? '100%' : '50%',
          alignItems: 'center',
          paddingStart: theme.spacing.lg,
          paddingEnd: 14,
          gap: 6,
        }}
      >
        <Text variant="caption" tone="muted" numberOfLines={2} style={{ flexShrink: 1 }}>
          {label}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hidden ? t.dashHero.showBalance : t.dashHero.hideBalance}
          onPress={onToggleHide}
          hitSlop={18}
          style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
        >
          <Ionicons
            name={hidden ? 'eye-off-outline' : 'eye-outline'}
            size={iconSize.sm}
            color={theme.color.textMuted}
          />
        </Pressable>
        {labelAccessory ?? null}
      </Row>
      <View
        style={{
          // With no figure under the label, the sides would start on the folder tab's step and
          // "To pay" would straddle the card's edge: start them below it.
          paddingTop: hideFigure ? Math.max(34, labelRow + 6) - labelRow + theme.spacing.sm : 0,
          paddingBottom: theme.spacing.xs,
          gap: theme.spacing.xs,
        }}
      >
        {hideFigure ? null : (
          <Row
            style={{
              // Centred so the sync spinner sits level with the figure, not in the corner.
              alignItems: 'center',
              gap: theme.spacing.sm,
              paddingHorizontal: theme.spacing.lg,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              {loading || catchUp ? (
                <Skeleton width={160} height={26} radius={8} />
              ) : hidden ? (
                <Text style={AMOUNT_STYLE} numberOfLines={1}>
                  {BALANCE_MASK}
                </Text>
              ) : amountText !== undefined ? (
                <ValueTick value={amountText}>
                  <Text
                    style={AMOUNT_STYLE}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.6}
                  >
                    {amountText}
                  </Text>
                </ValueTick>
              ) : (
                <ValueTick value={`${currency}${String(net)}`}>
                  <SplitMoney
                    amount={figure}
                    currency={currency}
                    locale={locale}
                    color={theme.color.text}
                    fontSize={AMOUNT_STYLE.fontSize}
                    weight="800"
                    wholeUnits
                  />
                </ValueTick>
              )}
            </View>
            {/* Beside the figure, not the label: the folder tab is half the card wide,
              and a spinner next to the label cut it to "Total you are o…". */}
            {settling || catchUp ? (
              <ActivityIndicator size="small" color={theme.color.brand} />
            ) : null}
          </Row>
        )}

        {sides === undefined ? (
          <Row style={{ alignItems: 'center', paddingHorizontal: theme.spacing.lg }}>
            <BalanceSide
              iconDisc
              uniformDecimals
              icon="arrow-down"
              color={theme.color.positive}
              amount={owed}
              label={t.homeDash.youLent}
              detail={owedDetail ?? plural(locale, owedGroups, t.homeDash.acrossGroups)}
              chips={owedChips}
              currency={currency}
              locale={locale}
              hidden={hidden}
              loading={loading || !!catchUp}
            />
            <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: theme.color.border }} />
            <BalanceSide
              iconDisc
              uniformDecimals
              icon="arrow-up"
              color={theme.color.owe}
              amount={owing}
              label={t.homeDash.youOwe}
              detail={owingDetail ?? plural(locale, owingGroups, t.homeDash.acrossGroups)}
              chips={owingChips}
              currency={currency}
              locale={locale}
              hidden={hidden}
              loading={loading || !!catchUp}
              trailing
            />
          </Row>
        ) : (
          sides
        )}
        {extra ?? null}
      </View>
      {footer ?? null}
    </GlassSurface>
  );
}

const AMOUNT_STYLE = { fontSize: 24, lineHeight: 30, fontWeight: '800' } as const;
