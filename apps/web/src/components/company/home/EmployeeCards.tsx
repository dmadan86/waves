'use client';

/**
 * The employee's own numbers: earned this week, advance left, and today's work. Only this person's rows are
 * read: the statement and the marks are filtered to their own member id on top of what the server lets through.
 */
import { useMemo } from 'react';
import Link from 'next/link';

import { companyStatement, type CurrencyCode } from '@waves/core';

import { useMoney } from '@/components/company/Bits';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { usePayRule } from '@/lib/company/calendar';
import { homeCardStrings } from '@/lib/company/b53Strings';
import { earnedThisWeek } from '@/lib/company/earnedThisWeek';
import { advanceLeft, firstWeekday } from '@/lib/company/homeMath';
import { useLocalized } from '@/lib/company/localized';
import { todayIso, useCompanyView } from '@/lib/company/view';
import { useAttendance, useWorkTasks } from '@/lib/company/workday';
import { useWorkStrings } from '@/lib/company/useCompanyStrings';

export function EarnedAndAdvance({ groupId }: { groupId: string }) {
  const s = useLocalized(homeCardStrings);
  const { locale } = useStrings();
  const view = useCompanyView(groupId);
  const fmt = useMoney(view.currency);
  const marks = useAttendance(groupId);
  const rule = usePayRule(groupId);
  const me = view.me;
  const lines = useMemo(() => {
    if (!me) return { earned: null, left: 0n };
    const st = companyStatement(view.entries, {
      memberId: me.id,
      from: '0000-01-01',
      to: '9999-12-31',
    });
    const dailyRate = me.daily_rate_minor
      ? BigInt(me.daily_rate_minor)
      : view.group?.company_default_daily_rate_minor
        ? BigInt(view.group.company_default_daily_rate_minor)
        : 0n;
    const earned = earnedThisWeek({
      memberId: me.id,
      saved: {
        payType: me.pay_type,
        payAmountMinor: me.pay_amount_minor,
        hourlyRateMinor: me.hourly_rate_minor,
        otRateMinor: me.ot_rate_minor,
      },
      dailyRate,
      currency: view.currency as CurrencyCode,
      rule,
      marks: [...marks.values()].filter((m) => m.memberId === me.id),
      today: todayIso(),
      firstWeekday: firstWeekday(locale),
    });
    return {
      earned,
      left: advanceLeft(st.totals.advances, st.totals.wageRecovery, st.totals.returned),
    };
  }, [me, view.entries, view.group, view.currency, rule, marks, locale]);
  if (!lines.earned && lines.left <= 0n) return null;
  return (
    <div className="panel">
      {lines.earned ? (
        <p>
          <strong>
            {fill(lines.earned.kind === 'days' ? s.earnedDays : s.earnedHours, {
              ...(lines.earned.kind === 'days'
                ? { days: lines.earned.days }
                : { hours: lines.earned.hours }),
              amount: fmt(lines.earned.amount),
            })}
          </strong>
        </p>
      ) : null}
      {lines.left > 0n ? (
        <p>
          <strong>{fill(s.advanceLeft, { amount: fmt(lines.left) })}</strong>
        </p>
      ) : null}
      {lines.earned ? <p className="faint">{s.tilesHint}</p> : null}
    </div>
  );
}

/** Today's tasks (and older open ones) assigned to this person. */
export function MyWorkToday({ groupId }: { groupId: string }) {
  const ws = useWorkStrings();
  const s = useLocalized(homeCardStrings);
  const view = useCompanyView(groupId);
  const tasks = useWorkTasks(groupId);
  const meId = view.me?.id ?? null;
  const today = todayIso();
  const mine = useMemo(
    () =>
      tasks
        .filter(
          (x) => x.memberId === meId && (x.day === today || (x.day < today && x.status !== 'done')),
        )
        .sort(
          (a, b) => a.day.localeCompare(b.day) || (a.dueTime ?? '').localeCompare(b.dueTime ?? ''),
        ),
    [tasks, meId, today],
  );
  if (!meId) return null;
  return (
    <section className="panel" aria-label={s.myWorkToday}>
      <div className="page-head">
        <h2>{s.myWorkToday}</h2>
        <Link className="btn soft" href={`/c/${groupId}/team?seg=work`}>
          {s.openTask}
        </Link>
      </div>
      {mine.length === 0 ? (
        <p className="faint">{s.noWorkToday}</p>
      ) : (
        mine.map((x) => (
          <div key={x.id} className="item">
            <span className="grow">
              <span className="title">{x.title}</span>
              <span className="meta">
                {[x.dueTime?.slice(0, 5), ws[x.status]].filter(Boolean).join(' · ')}
              </span>
            </span>
          </div>
        ))
      )}
    </section>
  );
}
