/**
 * The compact Home card: "Today's target X · Goal: Gold on track". One line, tap opens Forecast.
 * Mounted only when the forecast flag is on, so none of its work runs otherwise.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { StandardCard } from '@/components/standard';
import { useWealthMoney } from '@/components/wealth/parts';
import { fill, useStrings } from '@/i18n';
import { useForecast } from '@/lib/forecast/useForecast';
import { homeSummary } from '@/lib/forecast/viewModel';
import { router } from '@/lib/navigation';

export function ForecastHomeCard() {
  const theme = useTheme();
  const { t } = useStrings();
  const h = t.forecast.home;
  const fmt = useWealthMoney();
  const { loaded, view, currency } = useForecast();
  if (!loaded) return null;
  const sum = homeSummary(view);
  const goalText = sum.goal
    ? fill(
        sum.goal.status === 'tight'
          ? h.goalTight
          : sum.goal.status === 'short'
            ? h.goalShort
            : h.goalOnTrack,
        { name: sum.goal.name },
      )
    : null;
  const line =
    sum.today !== null
      ? [fill(h.today, { amount: fmt(sum.today, currency) }), goalText].filter(Boolean).join(' · ')
      : h.setup;
  return (
    <Pressable
      testID="forecast-home-card"
      accessibilityRole="button"
      accessibilityLabel={`${t.forecast.title}: ${line}`}
      onPress={() => router.push('/personal/forecast')}
    >
      <StandardCard>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          <Ionicons name="trending-up-outline" size={iconSize.md} color={theme.color.brand} />
          <Text style={{ flex: 1, fontWeight: '600' }} numberOfLines={2}>
            {line}
          </Text>
          <Ionicons name="chevron-forward" size={iconSize.sm} color={theme.color.textFaint} />
        </View>
      </StandardCard>
    </Pressable>
  );
}
