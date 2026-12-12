/**
 * The one summary card (docs/design-standard.md): the standard hero look (surface card, divider, compact stat discs) with a title (a tappable
 * month with a caret when `onTitlePress` is set), up to two figures with a green down-arrow / red
 * up-arrow disc and a third in a tinted pill (green, red when `negative`). Transactions,
 * Recurring, Budgets and Loans draw it (every figure is optional; `headline` and `progress` are optional extras); amounts arrive formatted, so currency rules stay with the caller.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect } from 'react';
import { I18nManager, Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { HERO_STAT_DISC, HERO_STAT_ICON } from '@/components/dashboard/heroSizes';
import { EASE_OUT } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';

import { StandardCard } from './parts';
import { ValueTick } from './ValueTick';

export interface SummaryFigure {
  label: string;
  value: string;
}

export function SummaryCard({
  title,
  titleHint,
  onTitlePress,
  money,
  expense,
  net,
  negative,
  footnote,
  headline,
  progress,
  subtitle,
  headlineLabel,
  onHeadlinePress,
  headlineActionLabel,
}: {
  title: string;
  /** A soft one-line caption under the title (Payments). */
  subtitle?: string;
  /** A small caption above `headline` ("Total pending"). */
  headlineLabel?: string;
  /** Adds a round arrow button at the end of the headline row (opens the list the figure sums). */
  onHeadlinePress?: () => void;
  /** Accessibility label for that button. */
  headlineActionLabel?: string;
  /** Accessibility label for the tappable title. */
  titleHint?: string;
  onTitlePress?: () => void;
  /** Money in (green down-arrow disc). */
  money?: SummaryFigure;
  /** Money out (red up-arrow disc). */
  expense?: SummaryFigure;
  /** What is left / the net, in the tinted pill. */
  net?: SummaryFigure;
  negative?: boolean;
  footnote?: string;
  /** A large figure under the title (Loans: the total outstanding). */
  headline?: string;
  /** Share used, 0..1 (not clamped above 1 for display; the bar fills at most): a bar under the figures. */
  progress?: { ratio: number; over?: boolean };
}) {
  const theme = useTheme();
  const c = theme.color;
  const titleText = (
    <Text style={{ fontSize: 15, lineHeight: 20, fontWeight: '700', color: c.text }}>{title}</Text>
  );
  const figures = (
    [
      [money, 'arrow-down', c.positive, c.positiveSoft],
      [expense, 'arrow-up', c.negative, c.negativeSoft],
    ] as const
  ).flatMap(([figure, icon, color, soft]) => (figure ? [{ figure, icon, color, soft }] : []));
  const divider = <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: c.border }} />;
  const head = (
    <>
      {headlineLabel ? (
        <Text variant="caption" tone="muted">
          {headlineLabel}
        </Text>
      ) : null}
      {headline ? (
        <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
          <ValueTick value={headline} style={{ flex: 1 }}>
            <Text
              style={{ fontSize: 24, lineHeight: 30, fontWeight: '800', color: c.text }}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {headline}
            </Text>
          </ValueTick>
          {onHeadlinePress ? (
            <Ionicons
              name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'}
              size={iconSize.lg}
              color={c.textMuted}
            />
          ) : null}
        </Row>
      ) : null}
    </>
  );
  return (
    <StandardCard style={{ gap: theme.spacing.sm }}>
      {onTitlePress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={titleHint ?? title}
          onPress={onTitlePress}
          hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}
        >
          {titleText}
          <Ionicons name="caret-down" size={iconSize.sm} color={c.textMuted} />
        </Pressable>
      ) : (
        titleText
      )}
      {subtitle ? (
        <Text variant="caption" tone="muted">
          {subtitle}
        </Text>
      ) : null}
      {onHeadlinePress && headline ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            headlineActionLabel ? `${headlineActionLabel}, ${headline}` : headline
          }
          onPress={onHeadlinePress}
          hitSlop={8}
          style={({ pressed }) => ({ gap: 2, opacity: pressed ? 0.7 : 1 })}
        >
          {head}
        </Pressable>
      ) : (
        head
      )}
      {figures.length > 0 || net ? (
        <>
          {/* The standard divider between the headline and the stats. */}
          <View style={{ height: 1, backgroundColor: c.border }} />
          <Row gap={0} style={{ alignItems: 'center' }}>
            {figures.map(({ figure, icon, color, soft }, i) => (
              <Row
                key={figure.label}
                style={{
                  flex: 1,
                  minWidth: 0,
                  alignItems: 'center',
                  gap: 8,
                  paddingStart: i > 0 ? theme.spacing.sm : 0,
                  paddingEnd: theme.spacing.sm,
                }}
              >
                <View
                  style={{
                    width: HERO_STAT_DISC,
                    height: HERO_STAT_DISC,
                    borderRadius: HERO_STAT_DISC / 2,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: soft,
                  }}
                >
                  <Ionicons name={icon} size={HERO_STAT_ICON} color={color} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {figure.label}
                  </Text>
                  <ValueTick value={figure.value}>
                    <Text
                      style={{ fontSize: 15, fontWeight: '700', color: c.text }}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                    >
                      {figure.value}
                    </Text>
                  </ValueTick>
                </View>
              </Row>
            ))}
            {figures.length > 0 && net ? divider : null}
            {net ? (
              <View
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingStart: figures.length > 0 ? theme.spacing.sm : 0,
                }}
              >
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {net.label}
                </Text>
                <View
                  style={{
                    alignSelf: 'flex-start',
                    maxWidth: '100%',
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                    borderRadius: 8,
                    backgroundColor: negative ? c.negativeSoft : c.positiveSoft,
                  }}
                >
                  <ValueTick value={net.value}>
                    <Text
                      style={{
                        fontSize: 15,
                        fontWeight: '700',
                        color: negative ? c.negative : c.positive,
                      }}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                    >
                      {net.value}
                    </Text>
                  </ValueTick>
                </View>
              </View>
            ) : null}
          </Row>
        </>
      ) : null}
      {progress ? (
        <View style={{ height: 6, borderRadius: 3, backgroundColor: c.border, overflow: 'hidden' }}>
          <ProgressFill ratio={progress.ratio} color={progress.over ? c.negative : c.brand} />
        </View>
      ) : null}
      {footnote ? (
        <Text variant="caption" tone="muted">
          {footnote}
        </Text>
      ) : null}
    </StandardCard>
  );
}

/** The bar's fill: glides to a new share (240ms ease-out) instead of jumping; a cut under reduced motion. */
function ProgressFill({ ratio, color }: { ratio: number; color: string }) {
  const reduceMotion = useReducedMotion();
  const target = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  const width = useSharedValue(target);
  useEffect(() => {
    width.set(reduceMotion ? target : withTiming(target, { duration: 240, easing: EASE_OUT }));
  }, [target, reduceMotion, width]);
  const fill = useAnimatedStyle(() => ({ width: `${width.get()}%` }));
  return <Animated.View style={[{ height: 6, backgroundColor: color }, fill]} />;
}
