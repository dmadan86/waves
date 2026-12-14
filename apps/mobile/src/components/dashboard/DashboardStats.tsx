/**
 * The hero card's figures under its headline, in Home's shape: a tinted round icon, a
 * muted label, the figure, and one quiet caption, split by hairlines. Two figures sit
 * beside their discs as Home's collect / pay pair does; three stack the disc over the
 * text so each column keeps its room at 320dp. A figure with somewhere to go opens it.
 *
 * Figures arrive formatted: the eye's mask and the loading bars are drawn here.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Skeleton, Text, useTheme } from '@waves/ui';

import { HERO_STAT_DISC, HERO_STAT_ICON } from '@/components/dashboard/heroSizes';
import { BALANCE_MASK } from '@/components/home/ScenicBalanceCard';

export type StatTone = 'positive' | 'negative' | 'brand' | 'warning';

export interface DashboardStat {
  readonly key: string;
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly tone: StatTone;
  readonly label: string;
  readonly value: string;
  /** Drawn in the negative ink (a shortfall), whatever the disc's tone. */
  readonly negativeValue?: boolean;
  readonly detail?: string | null;
  /** True for a count, which the eye leaves showing (it hides money). */
  readonly notMoney?: boolean;
  readonly onPress?: () => void;
}

export function DashboardStats({
  items,
  hidden,
  loading,
}: {
  items: readonly DashboardStat[];
  hidden: boolean;
  loading: boolean;
}) {
  const theme = useTheme();
  const stacked = items.length > 2;
  const ink: Record<StatTone, [string, string]> = {
    positive: [theme.color.positive, theme.color.positiveSoft],
    negative: [theme.color.negative, theme.color.negativeSoft],
    brand: [theme.color.brand, theme.color.brandSoft],
    warning: [theme.color.warning, theme.color.warningSoft],
  };
  const disc = HERO_STAT_DISC;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'stretch', paddingHorizontal: theme.spacing.lg }}
    >
      {items.map((item, i) => {
        const [color, soft] = ink[item.tone];
        const masked = hidden && !item.notMoney;
        const shown = masked ? BALANCE_MASK : item.value;
        const open = !!item.onPress && !loading;
        return (
          <View key={item.key} style={{ flex: 1, flexDirection: 'row', minWidth: 0 }}>
            {i > 0 ? (
              <View
                style={{ width: 1, alignSelf: 'stretch', backgroundColor: theme.color.border }}
              />
            ) : null}
            <Pressable
              accessibilityRole={open ? 'button' : undefined}
              accessibilityLabel={`${item.label} ${loading ? '' : shown}${item.detail ? `, ${item.detail}` : ''}`}
              disabled={!open}
              onPress={item.onPress}
              style={({ pressed }) => ({
                flex: 1,
                minWidth: 0,
                flexDirection: stacked ? 'column' : 'row',
                alignItems: stacked ? 'flex-start' : 'center',
                gap: stacked ? 2 : 8,
                paddingStart: i > 0 ? theme.spacing.sm : 0,
                paddingEnd: i < items.length - 1 ? theme.spacing.sm : 0,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <View
                style={{
                  width: disc,
                  height: disc,
                  borderRadius: disc / 2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: soft,
                }}
              >
                <Ionicons name={item.icon} size={HERO_STAT_ICON} color={color} />
              </View>
              <View
                style={
                  stacked ? { alignSelf: 'stretch', gap: 2 } : { flex: 1, minWidth: 0, gap: 2 }
                }
              >
                {/* Two lines: "Advances outstanding" is cut in a third of a phone. */}
                <Text variant="caption" tone="muted" numberOfLines={2}>
                  {item.label}
                </Text>
                {loading ? (
                  <Skeleton width={72} height={16} radius={6} />
                ) : (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.6}
                    style={{
                      color:
                        item.negativeValue && !masked ? theme.color.negativeText : theme.color.text,
                      fontSize: 18,
                      lineHeight: 23,
                      fontWeight: '700',
                    }}
                  >
                    {shown}
                  </Text>
                )}
                {item.detail && !loading ? (
                  <Text variant="micro" tone="muted" numberOfLines={1}>
                    {item.detail}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}
