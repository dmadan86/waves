/** One employee's attendance month: a tappable calendar (weekends red, today filled), counts by status and the picked day. */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import { directionalIcon, iconSize, Skeleton, Text, useTheme } from '@waves/ui';

import { withAlpha } from '@/components/company/dashboard/overviewKit';
import { StandardCard } from '@/components/standard';
import { useCalendar } from '@/data/companyCalendar';
import { useSync } from '@/sync';
import { useAttendance, type AttendanceStatus } from '@/data/companyWorkday';
import { isWeekend, monthCells, monthCounts, shiftMonth } from '@/data/employeeDetail';
import { todayIso } from '@/data/personal';
import { deviceCountry, useStrings } from '@/i18n';
import { firstWeekday } from '@/lib/weekStart';
import { showDate } from '@/lib/expenseDay';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

function AttendanceMonthBody({
  groupId,
  memberId,
  onViewAll,
  month: controlled,
  onMonth,
}: {
  groupId: string;
  memberId: string;
  /** Overview card: shows the "View full attendance" button. */
  onViewAll?: () => void;
  /** YYYY-MM kept by the parent so the Overview and Attendance tabs show the same month. */
  month?: string;
  onMonth?: (month: string) => void;
}) {
  const { t, locale } = useStrings();
  const theme = useTheme();
  const marks = useAttendance(groupId);
  const calendar = useCalendar(groupId);
  const today = todayIso();
  const [own, setOwn] = useState(today.slice(0, 7));
  const [picked, setPicked] = useState(today);
  const month = controlled ?? own;
  const setMonth = onMonth ?? setOwn;
  const start = firstWeekday(locale, deviceCountry());
  const counts = monthCounts(marks, memberId, month);
  // The picked day follows the month: today in this month, else the 1st.
  const selected = picked.startsWith(month)
    ? picked
    : month === today.slice(0, 7)
      ? today
      : `${month}-01`;
  const monthName = dateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
  const statusLabel = (s: AttendanceStatus | undefined): string =>
    s === 'present'
      ? t.company.attendancePresent
      : s === 'half'
        ? t.company.attHalfDay
        : s === 'absent'
          ? t.company.attendanceAbsent
          : '';
  const statusColor = (s: AttendanceStatus | undefined): string | undefined =>
    s === 'present'
      ? theme.color.positive
      : s === 'half'
        ? theme.color.warning
        : s === 'absent'
          ? theme.color.negative
          : undefined;
  const nav = (n: number, label: string, icon: 'chevron-back' | 'chevron-forward', off = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      disabled={off}
      hitSlop={6}
      onPress={() => setMonth(shiftMonth(month, n))}
      style={{
        width: 32,
        height: 32,
        borderRadius: theme.radius.xxl,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.brandSoft,
        opacity: off ? 0.4 : 1,
      }}
    >
      <Ionicons name={directionalIcon(icon)} size={iconSize.base} color={theme.color.brand} />
    </Pressable>
  );
  const legend = [
    { status: 'present', n: counts.present, icon: 'checkmark' },
    { status: 'half', n: counts.half, icon: 'contrast' },
    { status: 'absent', n: counts.absent, icon: 'close' },
  ] as const;
  const divider = { borderTopWidth: 1, borderTopColor: theme.color.border } as const;
  const selectedStatus = marks.get(`${memberId}|${selected}`)?.status;
  const holiday = calendar.holidays.find(
    (item) => item.startDay <= selected && item.endDay >= selected,
  );
  const onLeave = calendar.leave.some(
    (item) =>
      item.memberId === memberId &&
      item.status === 'approved' &&
      item.startDay <= selected &&
      item.endDay >= selected,
  );
  const note = [holiday?.name, onLeave ? t.calendar.leaveOnDay : null].filter(Boolean).join(' · ');

  return (
    <StandardCard style={{ gap: theme.spacing.sm, padding: theme.spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <Ionicons name="calendar-outline" size={iconSize.md} color={theme.color.brand} />
        <Text variant="subheading" numberOfLines={1} style={{ flexShrink: 1, fontWeight: '700' }}>
          {t.company.attendanceTitle}
        </Text>
        <View style={{ flex: 1 }} />
        {nav(-1, t.company.attendancePreviousMonth, 'chevron-back')}
        <Text variant="caption" numberOfLines={1} adjustsFontSizeToFit style={{ maxWidth: 120 }}>
          {monthName}
        </Text>
        {nav(1, t.company.attendanceNextMonth, 'chevron-forward', month >= today.slice(0, 7))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: 7 }, (_, i) => (
          <View key={`weekday-${i}`} style={{ width: '14.2857%', alignItems: 'center' }}>
            <Text
              variant="caption"
              tone={isWeekend((start + i) % 7) ? undefined : 'muted'}
              style={isWeekend((start + i) % 7) ? { color: theme.color.negative } : undefined}
            >
              {dateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
                new Date(Date.UTC(2026, 0, 4 + start + i)),
              )}
            </Text>
          </View>
        ))}
        {monthCells(month, start).map((date, i) => {
          if (!date) return <View key={i} style={{ width: '14.2857%', height: 44 }} />;
          const day = Number(date.slice(8));
          const isToday = date === today;
          const isSelected = date === selected;
          const weekend = isWeekend(new Date(`${date}T00:00:00Z`).getUTCDay());
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${showDate(date, locale)} ${statusLabel(marks.get(`${memberId}|${date}`)?.status)}`}
              onPress={() => setPicked(date)}
              style={{
                width: '14.2857%',
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: isToday ? theme.color.brand : 'transparent',
                  borderWidth: isSelected && !isToday ? 1.5 : 0,
                  borderColor: theme.color.brand,
                }}
              >
                <Text
                  variant="caption"
                  style={{
                    fontWeight: isToday ? '700' : '500',
                    color: isToday
                      ? theme.color.onBrand
                      : weekend
                        ? theme.color.negative
                        : theme.color.text,
                  }}
                >
                  {day}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ ...divider, flexDirection: 'row', paddingTop: theme.spacing.sm }}>
        {legend.map((item, i) => {
          const color = statusColor(item.status) ?? theme.color.text;
          return (
            <View
              key={item.status}
              accessible
              accessibilityLabel={`${statusLabel(item.status)}: ${item.n}`}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: theme.spacing.sm,
                borderLeftWidth: i > 0 ? 1 : 0,
                borderLeftColor: theme.color.border,
              }}
            >
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: theme.radius.xxl,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: withAlpha(color, 0.16),
                }}
              >
                <Ionicons name={item.icon} size={iconSize.base} color={color} />
              </View>
              <View>
                <Text variant="micro" tone="muted" numberOfLines={1}>
                  {statusLabel(item.status)}
                </Text>
                <Text variant="subheading" style={{ fontWeight: '700' }}>
                  {item.n}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
      <View style={{ ...divider, paddingTop: theme.spacing.sm, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          <Ionicons name="calendar-outline" size={iconSize.md} color={theme.color.brand} />
          <Text variant="body" style={{ flex: 1, fontWeight: '700' }} numberOfLines={1}>
            {showDate(selected, locale)}
          </Text>
          {selectedStatus ? (
            <View
              style={{
                paddingHorizontal: 10,
                paddingVertical: 3,
                borderRadius: theme.radius.pill,
                backgroundColor: withAlpha(statusColor(selectedStatus) ?? theme.color.text, 0.16),
              }}
            >
              <Text
                variant="caption"
                style={{ fontWeight: '700', color: statusColor(selectedStatus) }}
              >
                {statusLabel(selectedStatus)}
              </Text>
            </View>
          ) : null}
        </View>
        {note ? (
          <Text variant="micro" tone="muted">
            {note}
          </Text>
        ) : null}
      </View>
      {onViewAll ? (
        <Pressable
          hitSlop={{ top: 2, bottom: 2 }}
          accessibilityRole="button"
          onPress={onViewAll}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            minHeight: 40,
            borderRadius: theme.radius.sm,
            borderWidth: 1,
            borderColor: theme.color.border,
          }}
        >
          <Text variant="caption" style={{ color: theme.color.brand, fontWeight: '600' }}>
            {t.company.viewFullAttendance}
          </Text>
          <Ionicons
            name={directionalIcon('chevron-forward')}
            size={iconSize.sm}
            color={theme.color.brand}
          />
        </Pressable>
      ) : null}
    </StandardCard>
  );
}

type AttendanceMonthProps = Parameters<typeof AttendanceMonthBody>[0];

/** Marks come from the deferred mirror tables: a skeleton until they land, never an empty month. */
export function AttendanceMonth(props: AttendanceMonthProps) {
  const { deferredLoaded } = useSync();
  return deferredLoaded ? <AttendanceMonthBody {...props} /> : <Skeleton height={200} />;
}
