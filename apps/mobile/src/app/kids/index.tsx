/** Kids: what is due next across every child, one row per child, and the all-kids report. */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import type { PersonalChild } from '@waves/core';
import { iconSize, Screen, Text, useTheme } from '@waves/ui';

import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { PersonalGuard } from '@/components/PersonalGuard';
import {
  LIST_TILE,
  ListItem,
  PlainHeader,
  SectionHeader,
  StandardCard,
} from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { KidsReport } from '@/components/kids/KidsReport';
import { StatusPill, useWealthMoney } from '@/components/wealth/parts';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { useSpaceCurrency, useSpaceName } from '@/data/personalWealth';
import { useKids } from '@/data/kids';
import { isFormer } from '@/e2ee/space';
import { plural, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { childTxns, dueSoon, kidRowFigures } from '@/lib/kidsPlan';
import { dueText } from '@/lib/kidsText';
import { router } from '@/lib/navigation';
import { spaceParams } from '@/lib/rentalScope';

function KidsBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, locale } = useStrings();
  const k = t.kids;
  const fmt = useWealthMoney();
  const { space } = useLocalSearchParams<{ space?: string }>();
  const dc = useSpaceCurrency(space);
  const subtitle = useSpaceName(space);
  const ledger = usePersonalLedger(space);
  const kids = useKids(space);
  const [today] = useState(todayIso);
  const readOnly = isFormer(space ?? '');
  const tagged = useMemo(() => childTxns(ledger.txns, null), [ledger.txns]);
  const due = dueSoon(kids, today);
  const add = (): void => router.push({ pathname: '/kids/add', params: spaceParams(space) });
  const open = (c: PersonalChild): void =>
    router.push({ pathname: '/kids/[id]', params: { id: c.id, ...spaceParams(space) } });

  const addButton = readOnly ? undefined : (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={k.addChild}
      hitSlop={10}
      onPress={add}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
    >
      <Ionicons name="add" size={iconSize.lg} color={theme.color.brand} />
      <Text variant="body" style={{ color: theme.color.brand, fontWeight: '700' }}>
        {k.addShort}
      </Text>
    </Pressable>
  );

  if (kids.length === 0) {
    return (
      <Screen edges={[]}>
        <PlainHeader title={k.kids} subtitle={subtitle} />
        <View style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
          <PersonalEmpty
            title={k.trackTitle}
            body={k.trackSub}
            action={readOnly ? undefined : k.addChild}
            onAction={readOnly ? undefined : add}
          />
        </View>
      </Screen>
    );
  }

  const header = (
    <View style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.md }}>
      <LargeTitle collapse={collapse} title={k.kids} subtitle={subtitle} />
      {due.length > 0 ? (
        <StandardCard style={{ gap: theme.spacing.sm }}>
          <Text variant="body" style={{ fontWeight: '700' }}>
            {k.upcomingTitle}
          </Text>
          {due.slice(0, 5).map((d) => (
            <View key={d.key} style={{ alignItems: 'flex-start' }}>
              <StatusPill
                label={`${d.childName} · ${dueText(k, d)}`}
                tone={d.inDays < 0 ? 'negative' : 'warning'}
              />
            </View>
          ))}
        </StandardCard>
      ) : null}
      <Text variant="caption" tone="muted">
        {plural(locale, kids.length, k.childrenCount)}
      </Text>
    </View>
  );
  const footer = (
    <View style={{ gap: theme.spacing.md, paddingTop: theme.spacing.lg }}>
      <SectionHeader title={kids.length > 1 ? k.allKidsReport : k.reportTitle} />
      <KidsReport kids={kids} txns={tagged} currency={dc} today={today} />
    </View>
  );

  return (
    <Screen edges={[]}>
      <PlainHeader title={k.kids} subtitle={subtitle} trailing={addButton} collapse={collapse} />
      {/* A plain ScrollView, not FlashList: a family has a handful of children, and FlashList's view recycling crashed Fabric ("addViewAt ... already has a parent") when the list first replaced the empty state after saving a child. */}
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.xl,
        }}
      >
        {header}
        {kids.map((c, index) => {
          const first = index === 0;
          const last = index === kids.length - 1;
          const {
            currency: cur,
            next,
            spent,
            initial,
          } = kidRowFigures(c, tagged, today, dc, locale);
          return (
            <ListItem
              key={c.id}
              position={first ? (last ? 'only' : 'first') : last ? 'last' : 'middle'}
              leading={
                <View
                  style={{
                    width: LIST_TILE,
                    height: LIST_TILE,
                    borderRadius: theme.radius.sm,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: theme.color.brandSoft,
                  }}
                >
                  <Text variant="body" style={{ color: theme.color.brand, fontWeight: '800' }}>
                    {initial}
                  </Text>
                </View>
              }
              title={c.name}
              subtitle={[c.school, c.grade].filter(Boolean).join(' · ') || undefined}
              amount={fmt(spent, cur)}
              caption={next ? dueText(k, next) : k.thisYear}
              captionColor={
                next && next.inDays <= next.item.remindDaysBefore
                  ? next.inDays < 0
                    ? theme.color.negative
                    : theme.color.warning
                  : undefined
              }
              accessibilityLabel={c.name}
              chevron
              onPress={() => open(c)}
            />
          );
        })}
        {footer}
      </ScrollView>
    </Screen>
  );
}

export default function KidsScreen() {
  return (
    <PersonalGuard>
      <KidsBody />
    </PersonalGuard>
  );
}
