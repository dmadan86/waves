/** "Your dates": every private date, plus the festival reminders and their switches. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, View } from 'react-native';
import {
  Button,
  iconSize,
  Row,
  Screen,
  Text,
  Toggle,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';
import { defaultFestivals } from '@waves/core';

import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { DatesHeroArt } from '@/components/dates/DatesHeroArt';
import { ListCard, ListItem, LIST_TILE, PlainHeader, SectionHeader } from '@/components/standard';
import { usePersonalDates } from '@/data/personalDates';
import { useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { setFestivalOn, useDatePrefs } from '@/lib/dateReminders/store';
import { router } from '@/lib/navigation';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

const FESTIVAL_EMOJI: Record<
  string,
  { emoji: string; tint: 'peach' | 'pink' | 'mint' | 'coral' | 'sky' | 'lilac' }
> = {
  diwali: { emoji: '🪔', tint: 'peach' },
  holi: { emoji: '🎨', tint: 'pink' },
  eid_al_fitr: { emoji: '🕌', tint: 'mint' },
  eid_al_adha: { emoji: '🐑', tint: 'mint' },
  christmas: { emoji: '🎅', tint: 'coral' },
  pongal: { emoji: '🍯', tint: 'peach' },
  onam: { emoji: '🛶', tint: 'sky' },
};

export default function DatesScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const { profile } = useAuth();
  const dates = usePersonalDates();
  const { festivalsOn } = useDatePrefs();
  const [collapseRef, collapse] = useCollapsingTitle();

  const label = (d: (typeof dates)[number]): string =>
    d.name ? `${d.name} · ${t.dates.kinds[d.label]}` : t.dates.kinds[d.label];

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.dates.title} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.lg,
        }}
      >
        <LargeTitle collapse={collapse} title={t.dates.title} />
        <Row
          style={{
            alignItems: 'center',
            gap: theme.spacing.sm,
            padding: theme.spacing.lg,
            borderRadius: theme.radius.lg,
            backgroundColor: theme.tint.peach.bg,
          }}
        >
          <View style={{ flex: 1, gap: theme.spacing.sm, alignItems: 'flex-start' }}>
            <Text variant="heading" style={{ fontWeight: '800' }}>
              {t.dates.heroTitle}
            </Text>
            <Text variant="caption" style={{ color: theme.tint.peach.inkMuted }}>
              {t.dates.heroHint}
            </Text>
            <Button
              label={t.dates.addDate}
              size="sm"
              icon={<Ionicons name="add" size={iconSize.md} color={theme.color.onButtonPrimary} />}
              onPress={() => router.push('/dates/edit')}
            />
          </View>
          <DatesHeroArt size={96} />
        </Row>

        {dates.length ? (
          <ListCard>
            {dates.map((d, i) => (
              <ListItem
                key={d.id}
                title={label(d)}
                subtitle={dateTimeFormat(locale, {
                  day: 'numeric',
                  month: 'long',
                }).format(new Date(2024, d.month - 1, d.day, 12))}
                chevron
                onPress={() => router.push({ pathname: '/dates/edit', params: { id: d.id } })}
                divider={i > 0}
              />
            ))}
          </ListCard>
        ) : null}

        <View style={{ gap: theme.spacing.sm }}>
          <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
            <View
              style={{
                width: LIST_TILE,
                height: LIST_TILE,
                borderRadius: theme.radius.md,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.tint.lilac.bg,
              }}
            >
              <Ionicons name="calendar-outline" size={iconSize.lg} color={theme.tint.lilac.ink} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <SectionHeader title={t.dates.festivalsTitle} />
              <Text variant="caption" tone="muted">
                {t.dates.festivalsHint}
              </Text>
            </View>
          </Row>
          <ListCard>
            {defaultFestivals(profile?.country_code).map((id, i) => {
              const f = FESTIVAL_EMOJI[id];
              const tint = theme.tint[f?.tint ?? 'lilac'];
              return (
                <ListItem
                  key={id}
                  title={t.dates.festivals[id]}
                  divider={i > 0}
                  leading={
                    <View
                      style={{
                        width: LIST_TILE,
                        height: LIST_TILE,
                        borderRadius: theme.radius.md,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: tint.bg,
                      }}
                    >
                      <Text style={{ fontSize: 22 }}>{f?.emoji ?? '📅'}</Text>
                    </View>
                  }
                  trailing={
                    <Toggle
                      value={festivalsOn.includes(id)}
                      onValueChange={(on) => setFestivalOn(id, on)}
                      accessibilityLabel={t.dates.festivals[id]}
                    />
                  }
                />
              );
            })}
          </ListCard>
        </View>
      </ScrollView>
    </Screen>
  );
}
