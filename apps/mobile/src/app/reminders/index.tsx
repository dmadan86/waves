/** Family reminders: Today, Upcoming and Done, with each person's status and my own Accept / Done. */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import type { MemberStatus } from '@waves/core';
import { iconSize, Screen, Text, useTheme } from '@waves/ui';

import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PersonalGuard } from '@/components/PersonalGuard';
import {
  LIST_TILE,
  ListCard,
  ListItem,
  ListPill,
  PlainHeader,
  SegmentedPills,
} from '@/components/standard';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { StatusPill, type PillTone } from '@/components/wealth/parts';
import { useFamilyPeople, useReminderAgenda, useReminderWrites } from '@/data/familyReminders';
import { useSpaceName } from '@/data/personalWealth';
import { useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { useFamilyRemindersEnabled } from '@/lib/familyReminders/enabled';
import { router } from '@/lib/navigation';

type Tab = 'today' | 'upcoming' | 'done';
const TONE: Record<MemberStatus, PillTone> = {
  pending: 'neutral',
  accepted: 'warning',
  declined: 'negative',
  done: 'positive',
  missed: 'negative',
};

function RemindersBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const r = t.reminders;
  const { space } = useLocalSearchParams<{ space?: string }>();
  const groupId = space ?? '';
  const subtitle = useSpaceName(space);
  const enabled = useFamilyRemindersEnabled();
  const agenda = useReminderAgenda(groupId);
  const writes = useReminderWrites(groupId);
  const [collapseRef, collapse] = useCollapsingTitle();
  const { nameOf } = useFamilyPeople(groupId);
  const [tab, setTab] = useState<Tab>('today');
  const rows = agenda[tab];
  const when = dateTimeFormat(locale, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const empty = { today: r.emptyToday, upcoming: r.emptyUpcoming, done: r.emptyDone }[tab];

  const add = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={r.add}
      testID="reminders-add"
      hitSlop={10}
      onPress={() => router.push({ pathname: '/reminders/new', params: { space: groupId } })}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
    >
      <Ionicons name="add" size={iconSize.lg} color={theme.color.brand} />
      <Text variant="body" style={{ color: theme.color.brand, fontWeight: '700' }}>
        {r.add}
      </Text>
    </Pressable>
  );

  if (!enabled) {
    return (
      <Screen edges={[]}>
        <PlainHeader title={r.title} subtitle={subtitle} onBack={() => router.back()} />
        <View style={{ padding: theme.spacing.lg }}>
          <Text tone="muted">{r.offHint}</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={r.title}
        subtitle={subtitle}
        trailing={add}
        onBack={() => router.back()}
        collapse={collapse}
      />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.xl,
          gap: theme.spacing.md,
        }}
      >
        <LargeTitle collapse={collapse} title={r.title} subtitle={subtitle} />
        <SegmentedPills
          value={tab}
          onChange={setTab}
          options={[
            { value: 'today', label: r.today },
            { value: 'upcoming', label: r.upcoming },
            { value: 'done', label: r.done },
          ]}
        />
        {rows.length === 0 ? (
          <PersonalEmpty
            title={empty}
            body={r.rowSub}
            action={r.add}
            onAction={() => router.push({ pathname: '/reminders/new', params: { space: groupId } })}
          />
        ) : (
          <ListCard>
            {rows.map((row, i) => {
              const mine = row.members.find((m) => m.memberId === writes.memberId);
              const key = `${row.reminder.id}:${row.date}`;
              const act = (change: Parameters<typeof writes.answer>[2]): void =>
                void writes.answer(row.reminder.id, row.date, change);
              return (
                <View key={key}>
                  <ListItem
                    divider={i > 0}
                    testID={`reminder-${row.reminder.title}`}
                    leading={
                      <View
                        style={{
                          width: LIST_TILE,
                          height: LIST_TILE,
                          borderRadius: theme.radius.md,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: theme.color.brandSoft,
                        }}
                      >
                        <Ionicons
                          name="alarm-outline"
                          size={iconSize.md}
                          color={theme.color.brand}
                        />
                      </View>
                    }
                    title={row.reminder.title}
                    subtitle={`${when.format(new Date(row.dueMs))} · ${r.categories[row.reminder.category]}`}
                    trailing={
                      mine?.status === 'pending' ? (
                        <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
                          <ListPill
                            label={r.decline}
                            onPress={() => act({ response: 'declined' })}
                          />
                          <ListPill
                            filled
                            label={r.accept}
                            onPress={() => act({ response: 'accepted' })}
                          />
                        </View>
                      ) : mine && (mine.status === 'accepted' || mine.status === 'missed') ? (
                        <ListPill filled label={r.markDone} onPress={() => act({ done: true })} />
                      ) : undefined
                    }
                  />
                  <View
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      gap: theme.spacing.xs,
                      paddingHorizontal: theme.spacing.lg,
                      paddingBottom: theme.spacing.md,
                    }}
                  >
                    {row.members.map((m) => (
                      <StatusPill
                        key={m.memberId}
                        tone={TONE[m.status]}
                        label={`${nameOf(m.memberId)}: ${r.status[m.status]}`}
                      />
                    ))}
                  </View>
                </View>
              );
            })}
          </ListCard>
        )}
        <Text variant="caption" tone="muted">
          {r.syncNote}
        </Text>
      </ScrollView>
    </Screen>
  );
}

export default function RemindersScreen() {
  return (
    <PersonalGuard>
      <RemindersBody />
    </PersonalGuard>
  );
}
