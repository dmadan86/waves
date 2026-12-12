/**
 * The compact Home card: "Today's target X · Goal: Gold on track". One line, tap opens Forecast.
 * Mounted only when the forecast flag is on, so none of its work runs otherwise.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { StandardCard } from '@/components/standard';
import { useWealthMoney } from '@/components/wealth/parts';
import { fill, plural, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { saveForecastMissing } from '@/lib/planNudge/settings';
import { useForecast } from '@/lib/forecast/useForecast';
import { homeNeeds, homeSummary } from '@/lib/forecast/viewModel';
import { router } from '@/lib/navigation';
import { useEffect } from 'react';

export function ForecastHomeCard() {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const { session } = useAuth();
  const ownerId = session?.user?.id ?? '';
  const h = t.forecast.home;
  const fmt = useWealthMoney();
  const { loaded, view, currency } = useForecast();
  const sum = homeSummary(view);
  const needs = homeNeeds(view.asks);
  const missing = needs.income || needs.historyWeeks !== null;
  useEffect(() => {
    if (loaded && ownerId) void saveForecastMissing(ownerId, missing).catch(() => {});
  }, [loaded, ownerId, missing]);
  if (!loaded) return null;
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
      : missing
        ? fill(h.needs, {
            items: [
              needs.income ? h.needIncome : '',
              needs.historyWeeks !== null ? plural(locale, needs.historyWeeks, h.needHistory) : '',
            ]
              .filter(Boolean)
              .join(` ${t.ghostRemind.and} `),
          })
        : h.setup;
  return (
    <Pressable
      testID="forecast-home-card"
      accessibilityRole="button"
      accessibilityLabel={`${t.forecast.title}: ${line}`}
      onPress={() => {
        const first = view.asks.find((ask) => ask.kind !== 'cash');
        if (first?.kind === 'income')
          router.push({ pathname: '/personal/forecast', params: { open: 'income' } });
        else if (first?.kind === 'history')
          router.push({ pathname: '/personal/entry', params: { kind: 'expense' } });
        else router.push('/personal/forecast');
      }}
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
