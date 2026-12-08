/**
 * Leave balances of one person, one row per leave type: Earned / Taken (/ Requested) and a pill of the days
 * still available. The employee sees their own on their home; the owner sees a member's on that member's profile.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { StandardCard } from '@/components/standard';
import { daysText, useLeaveBalances } from '@/data/companyLeave';
import { plural, useStrings } from '@/i18n';
import { leaveTypeLabel } from '@/lib/leaveTypeLabel';

export function LeaveBalanceCard({
  groupId,
  memberId,
}: {
  groupId: string;
  memberId: string | null;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const rows = useLeaveBalances(groupId, memberId);
  if (rows.length === 0) return null;
  return (
    <StandardCard style={{ gap: theme.spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <Ionicons name="calendar-outline" size={iconSize.lg} color={theme.color.brand} />
        <Text variant="heading" accessibilityRole="header" style={{ fontSize: 18 }}>
          {t.calendar.leaveBalances}
        </Text>
      </View>
      {rows.map(({ type, balance, requested }, i) => {
        // balance.balance is earned (carried in + accrued) minus taken, from the leave rule itself.
        const earned = balance.carriedIn + balance.accrued;
        const negative = balance.balance < 0;
        return (
          <View
            key={type.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              paddingVertical: theme.spacing.sm,
              borderTopWidth: i > 0 ? 1 : 0,
              borderTopColor: theme.color.border,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontWeight: '700' }} numberOfLines={1}>
                {leaveTypeLabel(type.name, t)}
              </Text>
              <Text variant="caption" tone="muted">
                {[
                  `${t.calendar.leaveEarned} ${daysText(earned)}`,
                  `${t.calendar.leaveTaken} ${daysText(balance.used)}`,
                  requested > 0 ? `${t.calendar.leaveRequested} ${daysText(requested)}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <View
              style={{
                paddingHorizontal: theme.spacing.md,
                paddingVertical: 6,
                borderRadius: theme.radius.pill,
                backgroundColor: negative ? theme.color.negativeSoft : theme.color.brandSoft,
              }}
            >
              <Text
                variant="caption"
                style={{
                  fontWeight: '700',
                  color: negative ? theme.color.negative : theme.color.brand,
                }}
              >
                {t.calendar.leaveDaysAvailable.replace(
                  '{n}',
                  plural(locale, Math.round(balance.balance * 100) / 100, t.calendar.leaveDayCount),
                )}
              </Text>
            </View>
          </View>
        );
      })}
    </StandardCard>
  );
}
