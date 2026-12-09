/**
 * An employee's company home: one balance in words, three small numbers, their own
 * entries and one big +. No tabs, no other people, no budgets.
 */

import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from '@/lib/navigation';
import Ionicons from '@expo/vector-icons/Ionicons';

import { companyStatement } from '@waves/core';
import { Screen, Text, iconSize, useTheme } from '@waves/ui';

import { AttendanceMonth } from '@/components/company/AttendanceMonth';
import { MyWorkTodayCard } from '@/components/company/WorkdayEntries';
import { CompanyUpcomingCard } from '@/components/company/CompanyUpcomingCard';
import { CompanyOwnersCard } from '@/components/company/CompanyOwnersCard';
import { LeaveFormSheet, MyDatesSheet } from '@/components/company/CompanyCalendarSheets';
import { LeaveBalanceCard } from '@/components/company/LeaveBalances';
import { UpcomingTimeOff } from '@/components/company/UpcomingTimeOff';
import { TermInfo } from '@/components/company/TermInfo';
import { VoiceAddedStrip } from '@/components/VoiceAddedStrip';
import { DashBody, DashHeader, useMoney } from '@/components/company/dashboard/parts';
import { useCompanyRefresh } from '@/components/company/useCompanyRefresh';
import { ValueTick } from '@/components/standard/ValueTick';
import { CompanyStatementView } from '@/components/company/CompanyStatementView';
import { ListRow, StandardCard } from '@/components/standard';
import { useCompanyEntries, useCompanyPeople, useCompanySuspended } from '@/data/companyEntries';
import { usePayRule } from '@/data/companyCalendar';
import { useAttendance } from '@/data/companyWorkday';
import { advanceLeft } from '@/lib/advanceLeftPure';
import { todayIso } from '@/data/personal';
import { deviceCountry, fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { earnedThisWeek } from '@/lib/earnedThisWeek';
import { firstWeekday } from '@/lib/weekStart';
import { StatusScrollView } from '@/components/standard/StatusScrollView';

export function EmployeeHome({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const refresh = useCompanyRefresh();
  const { t, locale } = useStrings();
  const view = useCompanyEntries(groupId);
  const suspended = useCompanySuspended(groupId);
  const [leaveForm, setLeaveForm] = useState(false);
  const [dates, setDates] = useState(false);
  const people = useCompanyPeople(groupId, 'company').data ?? [];
  const fmt = useMoney(view.currency);
  const me = view.me;
  const attendance = useAttendance(groupId);
  const rule = usePayRule(groupId);
  const earned = me
    ? earnedThisWeek({
        memberId: me.id,
        saved: {
          payType: me.pay_type,
          payAmountMinor: me.pay_amount_minor,
          hourlyRateMinor: me.hourly_rate_minor,
          otRateMinor: me.ot_rate_minor,
        },
        dailyRate: me.daily_rate_minor
          ? BigInt(me.daily_rate_minor)
          : (view.defaultRateMinor ?? 0n),
        currency: view.currency,
        rule,
        marks: attendance.values(),
        today: todayIso(),
        firstWeekday: firstWeekday(locale, deviceCountry()),
      })
    : null;
  const earnedText = earned
    ? fill(earned.kind === 'days' ? t.company.earnedWeekDays : t.company.earnedWeekHours, {
        ...(earned.kind === 'days' ? { days: earned.days } : { hours: earned.hours }),
        amount: fmt(earned.amount),
      })
    : '';
  const boss =
    people.find((p) => p.member_id === me?.manager_id) ?? people.find((p) => p.role === 'admin');
  const month = todayIso().slice(0, 7);
  const sums = useMemo(() => {
    const mine = view.entries.filter(
      (e) => !e.paidByCompany && e.memberId === me?.id && !e.deleted,
    );
    const st = me
      ? companyStatement(view.entries, { memberId: me.id, from: '0000-01-01', to: '9999-12-31' })
      : null;
    return {
      advances: st?.totals.advances ?? 0n,
      advanceLeft: st
        ? advanceLeft(st.totals.advances, st.totals.wageRecovery, st.totals.returned)
        : 0n,
      spent: (st?.totals.expenses ?? 0n) + (st?.totals.allowance ?? 0n),
      wages: mine
        .filter(
          (e) =>
            (e.kind === 'wage_payment' || e.kind === 'wages') && e.occurredOn.startsWith(month),
        )
        .reduce((sum, e) => sum + e.amount, 0n),
    };
  }, [view.entries, me, month]);

  return (
    <Screen edges={[]}>
      <StatusScrollView
        refreshControl={refresh}
        contentContainerStyle={{ paddingBottom: clearance + 24 }}
        showsVerticalScrollIndicator={false}
      >
        <DashHeader
          groupId={groupId}
          view={view}
          showGear={false}
          voice
          exportMenu
          subtitle={
            boss ? fill(t.company.yourManager, { name: boss.display_name }) : t.company.yourOwners
          }
        />
        <DashBody>
          <VoiceAddedStrip groupId={groupId} />
          {view.entries.length === 0 ? (
            <Text variant="body" tone="muted">
              {t.company.welcomeEmployee}
            </Text>
          ) : null}
          <StandardCard style={{ gap: theme.spacing.sm }}>
            <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
              {(
                [
                  [t.company.advancesLabel, sums.advances],
                  [t.company.spentLabel, sums.spent],
                  [t.company.wagesThisMonth, sums.wages],
                ] as const
              ).map(([label, value]) => (
                <View key={label} style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text variant="micro" tone="muted" numberOfLines={2} style={{ flexShrink: 1 }}>
                      {label}
                    </Text>
                    {label === t.company.advancesLabel ? (
                      <TermInfo title={label} body={t.company.termAdvanceBody} />
                    ) : null}
                  </View>
                  <Text
                    variant="body"
                    style={{ fontWeight: '700' }}
                    adjustsFontSizeToFit
                    numberOfLines={1}
                  >
                    {fmt(value)}
                  </Text>
                </View>
              ))}
            </View>
            <View style={{ gap: 2 }}>
              <Text variant="micro" tone="muted">
                {t.company.tilesHint}
              </Text>
              {earned ? (
                <ValueTick value={earnedText}>
                  <Text variant="caption" style={{ fontWeight: '600' }}>
                    {earnedText}
                  </Text>
                </ValueTick>
              ) : null}
              {sums.advanceLeft > 0n ? (
                <Text variant="caption" style={{ fontWeight: '600' }}>
                  {fill(t.company.advanceLeft, { amount: fmt(sums.advanceLeft) })}
                </Text>
              ) : null}
            </View>
          </StandardCard>
          <MyWorkTodayCard groupId={groupId} />
          {me ? <AttendanceMonth groupId={groupId} memberId={me.id} /> : null}
          <LeaveBalanceCard groupId={groupId} memberId={me?.id ?? null} />
          <UpcomingTimeOff groupId={groupId} memberId={me?.id ?? null} />
          <CompanyOwnersCard groupId={groupId} myMemberId={me?.id} />
          {!suspended ? (
            <StandardCard>
              <ListRow
                leading={
                  <Ionicons
                    name="add-circle-outline"
                    size={iconSize.md}
                    color={theme.color.brand}
                  />
                }
                title={t.company.addEntry}
                onPress={() => router.push(`/group/${groupId}/company-entry`)}
                divider
              />
              <ListRow
                leading={
                  <Ionicons name="airplane-outline" size={iconSize.md} color={theme.color.brand} />
                }
                title={t.calendar.requestLeave}
                onPress={() => setLeaveForm(true)}
                divider
              />
              <ListRow
                leading={
                  <Ionicons name="calendar-outline" size={iconSize.md} color={theme.color.brand} />
                }
                title={t.calendar.myDates}
                onPress={() => setDates(true)}
              />
            </StandardCard>
          ) : null}
          <CompanyUpcomingCard groupId={groupId} />
          {me ? (
            <CompanyStatementView view={view} member={me} period="all" groupId={groupId} />
          ) : null}
        </DashBody>
      </StatusScrollView>
      <LeaveFormSheet
        groupId={groupId}
        visible={leaveForm && !suspended}
        onClose={() => setLeaveForm(false)}
        mode="request"
      />
      <MyDatesSheet
        groupId={groupId}
        visible={dates && !suspended}
        onClose={() => setDates(false)}
        memberId={me?.id}
      />
    </Screen>
  );
}
