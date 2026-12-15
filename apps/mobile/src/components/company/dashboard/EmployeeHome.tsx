/**
 * An employee's company home, on the dashboard Home and Personal open on: the hero carries
 * their wages this month, advances and spend, and their actions (add an entry, ask for
 * leave, their dates); below sit their day, attendance, leave and their own entries.
 * No tabs, no other people, no budgets.
 */

import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from '@/lib/navigation';

import { companyStatement } from '@waves/core';
import { Row, Text, useTheme } from '@waves/ui';

import { AttendanceMonth } from '@/components/company/AttendanceMonth';
import { MyWorkTodayCard } from '@/components/company/WorkdayEntries';
import { ComplaintsRow } from '@/components/company/tickets/ComplaintsRow';
import { CompanyUpcomingCard } from '@/components/company/CompanyUpcomingCard';
import { CompanyOwnersCard } from '@/components/company/CompanyOwnersCard';
import { LeaveFormSheet, MyDatesSheet } from '@/components/company/CompanyCalendarSheets';
import { LeaveBalanceCard } from '@/components/company/LeaveBalances';
import { UpcomingTimeOff } from '@/components/company/UpcomingTimeOff';
import { TermInfo } from '@/components/company/TermInfo';
import { VoiceAddedStrip } from '@/components/VoiceAddedStrip';
import { useMoney } from '@/components/company/dashboard/parts';
import { CompanyDashboardScreen } from '@/components/company/dashboard/CompanyDashboardScreen';
import { DashboardActions } from '@/components/dashboard/DashboardActions';
import { DashboardStats } from '@/components/dashboard/DashboardStats';
import { HomeBalanceCard } from '@/components/home/ScenicBalanceCard';
import { ValueTick } from '@/components/standard/ValueTick';
import { CompanyStatementView } from '@/components/company/CompanyStatementView';
import { useCompanyEntries, useCompanyPeople, useCompanySuspended } from '@/data/companyEntries';
import { usePayRule } from '@/data/companyCalendar';
import { useAttendance } from '@/data/companyWorkday';
import { advanceLeft } from '@/lib/advanceLeftPure';
import { todayIso } from '@/data/personal';
import { deviceCountry, fill, useStrings } from '@/i18n';
import { useBalanceHidden } from '@/lib/balanceHidden';
import { earnedThisWeek } from '@/lib/earnedThisWeek';
import { firstWeekday } from '@/lib/weekStart';

export function EmployeeHome({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const eye = useBalanceHidden();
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

  const masked = eye.hidden || !eye.ready;
  return (
    <CompanyDashboardScreen
      groupId={groupId}
      view={view}
      showGear={false}
      mic
      subtitle={
        boss ? fill(t.company.yourManager, { name: boss.display_name }) : t.company.yourOwners
      }
      overlays={
        <>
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
        </>
      }
      hero={(blurTarget) => (
        <HomeBalanceCard
          net={0n}
          owed={0n}
          owing={0n}
          owedGroups={0}
          owingGroups={0}
          label={t.company.wagesThisMonth}
          amountText={fmt(sums.wages)}
          currency={view.currency}
          locale={locale}
          hidden={masked}
          onToggleHide={eye.toggle}
          settling={false}
          loading={!view.ready || !eye.ready}
          blurTarget={blurTarget}
          sides={
            <DashboardStats
              hidden={masked}
              loading={!view.ready}
              items={[
                {
                  key: 'advances',
                  icon: 'time-outline',
                  tone: 'warning',
                  label: t.company.advancesLabel,
                  value: fmt(sums.advances),
                },
                {
                  key: 'spent',
                  icon: 'receipt-outline',
                  tone: 'brand',
                  label: t.company.spentLabel,
                  value: fmt(sums.spent),
                },
              ]}
            />
          }
          extra={
            <View style={{ gap: 2, paddingHorizontal: theme.spacing.lg }}>
              <Row style={{ alignItems: 'center', gap: 4 }}>
                <Text variant="micro" tone="muted" style={{ flexShrink: 1 }}>
                  {t.company.tilesHint}
                </Text>
                <TermInfo title={t.company.advancesLabel} body={t.company.termAdvanceBody} />
              </Row>
              {earned && !masked ? (
                <ValueTick value={earnedText}>
                  <Text variant="caption" style={{ fontWeight: '600' }}>
                    {earnedText}
                  </Text>
                </ValueTick>
              ) : null}
              {sums.advanceLeft > 0n && !masked ? (
                <Text variant="caption" style={{ fontWeight: '600' }}>
                  {fill(t.company.advanceLeft, { amount: fmt(sums.advanceLeft) })}
                </Text>
              ) : null}
            </View>
          }
          footer={
            suspended ? undefined : (
              <DashboardActions
                items={[
                  {
                    key: 'dates',
                    label: t.dashboard.myDates,
                    icon: 'calendar-outline',
                    onPress: () => setDates(true),
                  },
                  {
                    key: 'leave',
                    label: t.dashboard.leave,
                    icon: 'airplane-outline',
                    onPress: () => setLeaveForm(true),
                  },
                  {
                    key: 'add',
                    label: t.company.addEntry,
                    icon: 'add',
                    primary: true,
                    onPress: () => router.push(`/group/${groupId}/company-entry`),
                  },
                ]}
              />
            )
          }
        />
      )}
    >
      <VoiceAddedStrip groupId={groupId} />
      {view.entries.length === 0 ? (
        <Text variant="body" tone="muted">
          {t.company.welcomeEmployee}
        </Text>
      ) : null}
      <MyWorkTodayCard groupId={groupId} />
      <ComplaintsRow groupId={groupId} />
      {me ? <AttendanceMonth groupId={groupId} memberId={me.id} /> : null}
      <LeaveBalanceCard groupId={groupId} memberId={me?.id ?? null} />
      <UpcomingTimeOff groupId={groupId} memberId={me?.id ?? null} />
      <CompanyOwnersCard groupId={groupId} myMemberId={me?.id} />
      <CompanyUpcomingCard groupId={groupId} />
      {me ? <CompanyStatementView view={view} member={me} period="all" groupId={groupId} /> : null}
    </CompanyDashboardScreen>
  );
}
