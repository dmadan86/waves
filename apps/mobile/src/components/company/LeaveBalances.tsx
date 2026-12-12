/**
 * Leave balances of one person, one row per leave type: Earned / Taken (/ Requested) and a pill of the days
 * still available. The employee sees their own on their home; the owner sees a member's on that member's profile.
 */

import { View } from 'react-native';

import { useTheme } from '@waves/ui';

import { ListCard, ListItem, SectionHeader } from '@/components/standard';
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
    <View style={{ gap: theme.spacing.sm }}>
      <SectionHeader title={t.calendar.leaveBalances} />
      <ListCard>
        {rows.map(({ type, balance, requested }, i) => {
          // balance.balance is earned (carried in + accrued) minus taken, from the leave rule itself.
          const earned = balance.carriedIn + balance.accrued;
          const negative = balance.balance < 0;
          return (
            <ListItem
              key={type.id}
              divider={i > 0}
              title={leaveTypeLabel(type.name, t)}
              subtitle={[
                `${t.calendar.leaveEarned} ${daysText(earned)}`,
                `${t.calendar.leaveTaken} ${daysText(balance.used)}`,
                requested > 0 ? `${t.calendar.leaveRequested} ${daysText(requested)}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              amount={t.calendar.leaveDaysAvailable.replace(
                '{n}',
                plural(locale, Math.round(balance.balance * 100) / 100, t.calendar.leaveDayCount),
              )}
              amountColor={negative ? theme.color.negative : theme.color.brand}
            />
          );
        })}
      </ListCard>
    </View>
  );
}
