'use client';

/**
 * Owner-only home cards, as on the phone: money (pending, paid vs last month, advances), working capital
 * with the company-wide caps, the attendance card and upcoming time off. Everything here is read from
 * the same rows the server already limited to this viewer; the owner sees the whole company, a manager
 * only their team (attendance, time off). Money cards and capital are never rendered for a manager.
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';

import {
  capUsages,
  companySpendItems,
  dashboardStats,
  paidToVendors,
  workingCapital,
} from '@waves/core';

import { useMoney } from '@/components/company/Bits';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { useCalendar } from '@/lib/company/calendar';
import {
  capitalPermille,
  dayBreakdown,
  upcomingLeave,
  vsLastMonth,
  type DayState,
} from '@/lib/company/homeMath';
import { homeCardStrings, type HomeCardStrings } from '@/lib/company/b53Strings';
import { useLocalized } from '@/lib/company/localized';
import { useVendorsData } from '@/lib/company/useVendors';
import { memberName, todayIso, useCompanyView } from '@/lib/company/view';
import { useAttendance, useWorkdayAccess } from '@/lib/company/workday';
import { useCalendarStrings } from '@/lib/company/useCompanyStrings';

export function MoneyCards({ groupId }: { groupId: string }) {
  const s = useLocalized(homeCardStrings);
  const { locale } = useStrings();
  const view = useCompanyView(groupId);
  const { vendors } = useVendorsData(groupId);
  const fmt = useMoney(view.currency);
  const stats = useMemo(
    () =>
      view.isOwner
        ? // Departed people too: an unpaid claim or advance does not go away when someone leaves.
          dashboardStats(
            view.entries,
            view.members.map((m) => m.id),
            todayIso(),
          )
        : null,
    [view.isOwner, view.entries, view.members],
  );
  if (!stats) return null;
  const toVendors = paidToVendors(vendors.lines, todayIso());
  const paidMonth = stats.paidThisMonth + toVendors.thisMonth;
  const paidBefore = stats.paidLastMonth + toVendors.lastMonth;
  const change = vsLastMonth(paidMonth, paidBefore);
  const pct = change
    ? `${change.dir === 'up' ? '+' : '-'}${new Intl.NumberFormat(locale).format(change.pct)}%`
    : null;
  const base = `/c/${groupId}`;
  const rows = [
    {
      label: s.pendingPayments,
      value: fmt(stats.owes),
      caption:
        stats.pendingPayments > 0
          ? fill(s.paymentsPendingN, { n: String(stats.pendingPayments) })
          : s.nothingToPay,
      href: `${base}/payments`,
    },
    {
      label: s.paidMonth,
      value: fmt(paidMonth),
      caption:
        paidMonth === 0n && paidBefore === 0n
          ? s.noPaymentsYet
          : pct
            ? fill(s.vsLast, { pct })
            : null,
      href: `${base}/payments`,
    },
    {
      label: s.advancesOut,
      value: fmt(stats.advancesOutstanding),
      caption:
        stats.advancesOutstanding > 0n
          ? fill(s.holdersN, { n: String(stats.advanceHolders) })
          : s.noAdvancesOut,
      href: `${base}/team?seg=people`,
    },
  ];
  return (
    <section className="panel" aria-label={s.moneyTitle}>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.map((r) => (
          <li key={r.label}>
            <Link href={r.href} className="item">
              <span className="grow">
                <span className="title">{r.label}</span>
                {r.caption ? <span className="meta">{r.caption}</span> : null}
              </span>
              <strong>{r.value}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function periodWord(
  s: HomeCardStrings,
  period: 'days' | 'week' | 'month' | 'year',
  days: number,
): string {
  if (period === 'week') return s.perWeek;
  if (period === 'month') return s.perMonth;
  if (period === 'year') return s.perYear;
  return days <= 1 ? s.perDay : fill(s.perDays, { n: String(days) });
}

/** Working capital left and each company-wide cap; caps only warn. Changing them lives in settings. */
export function WorkingCapitalCard({ groupId }: { groupId: string }) {
  const s = useLocalized(homeCardStrings);
  const view = useCompanyView(groupId);
  const fmt = useMoney(view.currency);
  const vendors = useVendorsData(groupId);
  const calc = useMemo(() => {
    if (!view.isOwner) return null;
    const spend = companySpendItems(view.entries, vendors.vendors.lines);
    return {
      cap: workingCapital(view.policies, spend),
      usages: capUsages(view.policies, spend, todayIso()),
    };
  }, [view.isOwner, view.entries, view.policies, vendors.vendors.lines]);
  if (!calc || !view.ready) return null;
  const { cap, usages } = calc;
  const low = cap.left < 0n;
  return (
    <section className="panel" aria-label={s.capitalTitle}>
      <div className="page-head">
        <h2>{s.capitalTitle}</h2>
        <Link className="btn soft" href={`/c/${groupId}/settings`}>
          {cap.set ? s.capitalEdit : s.capitalSet}
        </Link>
      </div>
      {cap.set ? (
        <>
          <strong style={low ? { color: 'var(--w-negative)' } : undefined}>
            {fill(s.capitalLeft, { left: fmt(cap.left), total: fmt(cap.capital) })}
          </strong>
          <span className="bar-track" aria-hidden="true">
            <span
              className="bar-fill"
              style={{
                width: `${capitalPermille(cap.left, cap.capital) / 10}%`,
                background: low ? 'var(--w-negative)' : 'var(--w-brand)',
              }}
            />
          </span>
        </>
      ) : (
        <p className="faint">{s.capitalHint}</p>
      )}
      {usages.map((u) => {
        const permille = u.limit > 0n ? Number((u.used * 1000n) / u.limit) : 1000;
        return (
          <div key={u.ruleId} className="bar-row">
            <span className="faint" style={u.over ? { color: 'var(--w-negative)' } : undefined}>
              {u.over ? `${s.capOver}: ` : ''}
              {fill(s.capUsage, {
                used: fmt(u.used),
                limit: fmt(u.limit),
                period: periodWord(s, u.period, u.days),
              })}
            </span>
            <span className="bar-track" aria-hidden="true">
              <span
                className="bar-fill"
                style={{
                  width: `${Math.min(1000, permille) / 10}%`,
                  background: u.over ? 'var(--w-negative)' : 'var(--w-brand)',
                }}
              />
            </span>
          </div>
        );
      })}
    </section>
  );
}

const STATES: readonly DayState[] = ['present', 'leave', 'unmarked', 'absent'];

/** Present / leave / not marked / absent for a picked day, over the people this viewer may mark. */
export function AttendanceCard({ groupId }: { groupId: string }) {
  const s = useLocalized(homeCardStrings);
  const access = useWorkdayAccess(groupId);
  const marks = useAttendance(groupId);
  const cal = useCalendar(groupId);
  const [day, setDay] = useState(todayIso());
  const today = todayIso();
  const counts = useMemo(
    () =>
      dayBreakdown(
        access.people.map((p) => p.id),
        marks,
        cal.leave,
        day,
      ),
    [access.people, marks, cal.leave, day],
  );
  if (!access.enabled || !access.canManage) return null;
  const total = access.people.length;
  const label: Record<DayState, string> = {
    present: s.attPresent,
    leave: s.attLeave,
    unmarked: s.attUnmarked,
    absent: s.attAbsent,
  };
  const tone: Record<DayState, string> = {
    present: 'var(--w-brand)',
    leave: 'var(--w-brand-soft)',
    unmarked: 'var(--w-border-strong)',
    absent: 'var(--w-negative)',
  };
  return (
    <section className="panel" aria-label={s.attTitle}>
      <div className="page-head">
        <h2>{s.attTitle}</h2>
        <label className="faint">
          {s.attDate}{' '}
          <input
            type="date"
            value={day}
            max={today}
            onChange={(event) => event.target.value && setDay(event.target.value)}
          />
        </label>
      </div>
      {total === 0 ? (
        <p className="faint">{s.attNobody}</p>
      ) : (
        <>
          <strong>
            {fill(s.attPresentOf, { n: String(counts.present), total: String(total) })}
          </strong>
          <span className="bar-track" aria-hidden="true" style={{ display: 'flex' }}>
            {STATES.map((k) =>
              counts[k] > 0 ? (
                <span
                  key={k}
                  style={{ width: `${(counts[k] * 100) / total}%`, background: tone[k] }}
                />
              ) : null,
            )}
          </span>
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            {STATES.map((k) => (
              <li key={k} className="faint">
                {label[k]}: <b>{counts[k]}</b>
              </li>
            ))}
          </ul>
          <Link className="btn soft" href={`/c/${groupId}/team?seg=attendance`}>
            {s.attMark}
          </Link>
        </>
      )}
    </section>
  );
}

const dateText = (locale: string, iso: string): string =>
  new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** Leave from today on: the whole team over the next 14 days (owner, manager) or one person's own (employee). */
export function UpcomingTimeOff({
  groupId,
  memberId,
}: {
  groupId: string;
  /** One person's own leave; leave out for the people the viewer manages. */
  memberId?: string | null;
}) {
  const s = useLocalized(homeCardStrings);
  const { locale } = useStrings();
  const { t } = useStrings();
  const cs = useCalendarStrings();
  const cal = useCalendar(groupId);
  const view = useCompanyView(groupId);
  const mine = Boolean(memberId);
  const rows = useMemo(
    () =>
      upcomingLeave(
        // Team view: only the people this viewer manages (owner: all employees and managers).
        mine ? cal.leave : cal.leave.filter((l) => view.manageableIds.has(l.memberId)),
        todayIso(),
        mine ? { memberId, limit: 5 } : { withinDays: 14, limit: 5 },
      ),
    [cal.leave, mine, memberId, view.manageableIds],
  );
  if (rows.length === 0) return null;
  return (
    <section className="panel" aria-label={s.timeOffTitle}>
      <div className="page-head">
        <h2>{s.timeOffTitle}</h2>
        <Link className="btn soft" href={`/c/${groupId}/calendar`}>
          {s.seeAll}
        </Link>
      </div>
      {rows.map((l) => {
        const type =
          cal.leaveTypes.find((x) => x.id === l.leaveTypeId)?.name ??
          (l.kind === 'casual' ? cs.leaveCasual : l.kind === 'sick' ? cs.leaveSick : cs.leaveOther);
        const who = mine
          ? null
          : memberName(
              view.members.find((m) => m.id === l.memberId),
              t.company.common.someone,
            );
        const range =
          l.startDay === l.endDay
            ? dateText(locale, l.startDay)
            : `${dateText(locale, l.startDay)} – ${dateText(locale, l.endDay)}`;
        return (
          <div key={l.id} className="item">
            <span className="grow">
              <span className="title">{who ?? type}</span>
              <span className="meta">
                {[
                  who ? type : null,
                  range,
                  l.halfDay ? s.halfDay : null,
                  l.status === 'pending' ? s.pendingTag : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
          </div>
        );
      })}
    </section>
  );
}
