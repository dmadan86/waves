/**
 * The Family home's "Reminders" card (calm screens): the next family reminders as hairline rows
 * with a status pill (Done / Accepted / Waiting) and "N this week" at the top. Same data as the
 * Reminders screen (`useReminderAgenda`, end-to-end encrypted on the phone); hidden while the
 * family reminders flag is off.
 */

import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Row, Text, useTheme } from '@waves/ui';

import { StandardCard } from '@/components/standard';
import { useFamilyPeople, useReminderAgenda } from '@/data/familyReminders';
import { plural, useStrings } from '@/i18n';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { useFamilyRemindersEnabled } from '@/lib/familyReminders/enabled';
import { router } from '@/lib/navigation';

import { useCalmPalette } from './CalmKit';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function FamilyRemindersCalm({ groupId }: { groupId: string }) {
  const enabled = useFamilyRemindersEnabled();
  if (!enabled) return null;
  return <Card groupId={groupId} />;
}

function Card({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const pal = useCalmPalette();
  const { t, locale } = useStrings();
  const r = t.reminders;
  const agenda = useReminderAgenda(groupId);
  const { nameOf } = useFamilyPeople(groupId);
  const rows = [...agenda.today, ...agenda.upcoming];
  const [now] = useState(Date.now);
  const week = rows.filter((row) => row.dueMs <= now + WEEK_MS).length;
  const when = dateTimeFormat(locale, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const open = (): void => router.push({ pathname: '/reminders', params: { space: groupId } });
  if (rows.length === 0) return null;
  return (
    <StandardCard style={{ paddingVertical: theme.spacing.md }}>
      <Pressable accessibilityRole="button" accessibilityLabel={r.title} onPress={open}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center', paddingBottom: 10 }}>
          <Text style={{ fontWeight: '700', fontSize: 16 }}>{r.title}</Text>
          <Text variant="caption" tone="muted">
            {plural(locale, week, t.calmScreens.remindersThisWeek)}
          </Text>
        </Row>
      </Pressable>
      {rows.slice(0, 3).map((row) => {
        const statuses = row.members.map((m) => m.status);
        const status =
          statuses.length > 0 && statuses.every((x) => x === 'done')
            ? 'done'
            : statuses.includes('accepted')
              ? 'accepted'
              : 'pending';
        const pill =
          status === 'done'
            ? { bg: pal.chipPositiveBg, ink: pal.chipPositiveInk }
            : { bg: pal.avatarBg, ink: pal.avatarInk };
        const who = row.members[0] ? nameOf(row.members[0].memberId) : '';
        return (
          <Pressable
            key={`${row.reminder.id}:${row.date}`}
            accessibilityRole="button"
            onPress={open}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingVertical: 10,
              borderTopWidth: 1,
              borderTopColor: theme.color.border,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 15 }}>
                {row.reminder.title}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {[who, when.format(new Date(row.dueMs))].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <View
              style={{
                height: 28,
                paddingHorizontal: 12,
                borderRadius: 14,
                backgroundColor: pill.bg,
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: pill.ink }}>
                {r.status[status]}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </StandardCard>
  );
}
