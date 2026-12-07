'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  attendanceHoursText,
  buildWageRun,
  minorUnitScale,
  normaliseDecimalInput,
  outstandingAdvance,
  parseMinorInput,
  nextWagePeriod,
  rowTerms,
  startingRow,
  wageDueOutstanding,
  wageLinePayload,
  planWageRuns,
  sendWageRuns,
  wageRunTotals,
  wageSiteSplit,
  type CurrencyCode,
  type WageMode,
  type WageRow,
  type WageTerms,
} from '@waves/core';

import { CompanyFrame } from '@/components/CompanyFrame';
import { SkeletonRows } from '@/components/Skeleton';
import { usePayRule, workedDaysText } from '@/lib/company/calendar';
import { useEmployeeActions } from '@/lib/company/employeeDetail';
import { useEntryActions } from '@/lib/company/entryActions';
import { todayIso, memberName, useCompanyView } from '@/lib/company/view';
import { useAttendance } from '@/lib/company/workday';
import { fillText } from '@/lib/company/wagesStrings';
import { b55 } from '@/lib/company/b55Strings';
import { useLocalized } from '@/lib/company/localized';
import { printHtml } from '@/lib/company/print';
import { renderPayslipHtml, syncedSlip } from '@/lib/company/wagesPayslip';
import { useStrings } from '@/i18n-context';
import { isRtlLanguage } from '@/i18n';
import { useWagesStrings } from '@/lib/company/useCompanyStrings';
import { useWagesSites } from '@/lib/company/wagesSites';
import { money } from '@/lib/money';
import { friendlyError } from '@/lib/errors';

type Span = 'week' | 'last' | 'month';
type Status = 'present' | 'leave' | 'absent';
type Filter = 'all' | Status;
type Row = WageRow;
interface Slip {
  readonly id: string;
  readonly memberId: string;
  readonly start: string;
  readonly end: string;
  readonly paidOn: string;
  readonly line: ReturnType<typeof buildWageRun>[number];
}

function shiftDay(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function spanRange(span: Span, today: string): { start: string; end: string } {
  if (span === 'week') return { start: shiftDay(today, -6), end: today };
  if (span === 'last') return { start: shiftDay(today, -13), end: shiftDay(today, -7) };
  return { start: `${today.slice(0, 8)}01`, end: today };
}

export default function CompanyWagesPage() {
  const s = useWagesStrings();
  const x = useLocalized(b55);
  const { language, locale } = useStrings();
  const { groupId } = useParams<{ groupId: string }>();
  const view = useCompanyView(groupId);
  const actions = useEntryActions(groupId);
  const employee = useEmployeeActions(groupId);
  const attendance = useAttendance(groupId);
  const rule = usePayRule(groupId);
  const { sites, onSites } = useWagesSites(groupId);
  const currency = view.currency as CurrencyCode;
  const fmt = (minor: bigint): string => money(minor, view.currency);

  const [span, setSpan] = useState<Span>('week');
  const { start, end } = spanRange(span, todayIso());
  const [terms, setTerms] = useState<Record<string, Row>>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [split, setSplit] = useState<Record<string, string[]>>({});
  const [rateFor, setRateFor] = useState<string | null>(null);
  const [rateText, setRateText] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id per run (per period start): a retry after a dropped connection replays instead of paying twice.
  const runIds = useRef(new Map<string, string>());
  // A line keeps its payment id across retries too: the server replays a run only when its lines are identical.
  const lineIds = useRef(new Map<string, string>());
  const [progress, setProgress] = useState<string | null>(null);
  // The payment entry id of each line sent, kept after the run so its slip can be offered.
  const paidIds = useRef(new Map<string, string>());
  const [slips, setSlips] = useState<ReadonlyMap<string, Slip>>(new Map());

  const defaultRate = view.group?.company_default_daily_rate_minor
    ? BigInt(view.group.company_default_daily_rate_minor)
    : 0n;
  const people = view.members.filter(
    (m) => !m.left_at && view.manageableIds.has(m.id) && m.role === 'member',
  );
  // Each person is paid from the day after their last paid day up to `end`, so no day is skipped
  // or locked; null = paid through `end`.
  const periodOf = (memberId: string) => nextWagePeriod(view.entries, memberId, start, end);
  const startOf = (memberId: string): string => periodOf(memberId)?.start ?? start;
  const rateOf = (memberId: string): bigint => {
    const m = people.find((p) => p.id === memberId);
    return m?.daily_rate_minor ? BigInt(m.daily_rate_minor) : defaultRate;
  };
  // Until chosen, a person on exactly one site is paid to that site.
  const pickedFor = (memberId: string): string[] => {
    const own = onSites.get(memberId) ?? [];
    return (split[memberId] ?? (own.length === 1 ? own : [])).filter((id) =>
      sites.some((site) => site.id === id),
    );
  };

  // Days come from attendance for this period (present = 1, half = 0.5) until the person is edited.
  const daysOf = (memberId: string): string =>
    workedDaysText(attendance.values(), memberId, startOf(memberId), end, rule);
  // The saved pay type decides how the row starts; attendance fills days, hours and overtime.
  const defaultRow = (memberId: string): Row => {
    const m = people.find((p) => p.id === memberId);
    const h = attendanceHoursText(attendance.values(), memberId, startOf(memberId), end);
    return startingRow({
      saved: {
        payType: m?.pay_type,
        payAmountMinor: m?.pay_amount_minor,
        hourlyRateMinor: m?.hourly_rate_minor,
        otRateMinor: m?.ot_rate_minor,
      },
      dailyRate: rateOf(memberId),
      currency,
      periodDays:
        Math.round(
          (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${startOf(memberId)}T00:00:00Z`)) /
            86400000,
        ) + 1,
      daysText: daysOf(memberId),
      hoursText: h.hours,
      otHoursText: h.otHours,
    });
  };
  const dueOf = (memberId: string): bigint => wageDueOutstanding(view.entries, memberId);

  const { termMap, badIds } = useMemo(() => {
    const map = new Map<string, WageTerms>();
    const bad = new Set<string>();
    for (const m of people) {
      if (!periodOf(m.id)) continue;
      const r = rowTerms(terms[m.id] ?? defaultRow(m.id), {
        currency,
        dailyRate: rateOf(m.id),
        dueOutstanding: dueOf(m.id),
      });
      if (r.invalid) bad.add(m.id);
      else if (r.terms) map.set(m.id, r.terms);
    }
    return { termMap: map, badIds: bad };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    terms,
    view.entries,
    view.members,
    view.manageableIds,
    currency,
    start,
    end,
    attendance,
    rule,
    defaultRate,
  ]);

  const statusOf = (memberId: string): Status => {
    const onLeave = rule.leave.some(
      (l) =>
        l.memberId === memberId &&
        l.status === 'approved' &&
        l.startDay <= end &&
        l.endDay >= start,
    );
    const days = daysOf(memberId).trim();
    const worked = days !== '' && Number(days) !== 0;
    if (onLeave && !worked) return 'leave';
    return worked ? 'present' : 'absent';
  };
  const statuses = new Map(people.map((m) => [m.id, statusOf(m.id)] as const));
  const countOf = (f: Filter): number =>
    f === 'all' ? people.length : people.filter((m) => statuses.get(m.id) === f).length;
  const shown = people.filter((m) => filter === 'all' || statuses.get(m.id) === filter);
  const lines = buildWageRun(view.entries, termMap, end, minorUnitScale(currency));
  // Only people in the current filter are paid, so nobody is paid out of sight.
  const visible = new Set(shown.map((m) => m.id));
  const chosen = lines.filter((l) => !skipped.has(l.memberId) && visible.has(l.memberId));
  const totals = wageRunTotals(chosen);
  const totalWages = chosen.reduce((sum, l) => sum + l.paid, 0n);

  const teamIds = new Set(people.map((m) => m.id));
  const workingDays = new Set(
    [...attendance.values()]
      .filter(
        (m) => teamIds.has(m.memberId) && m.day >= start && m.day <= end && m.status !== 'absent',
      )
      .map((m) => m.day),
  ).size;

  const slipFor = (memberId: string) => syncedSlip(slips, memberId, { start, end }, view.entries);
  const downloadSlip = (m: (typeof people)[number], slip: Slip): void => {
    const { line } = slip;
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
    printHtml(
      renderPayslipHtml(
        {
          companyName: view.name,
          logoUrl: null,
          employeeName: memberName(m, 'Someone'),
          employeeId: m.employee_id,
          periodStart: slip.start,
          periodEnd: slip.end,
          paidOn: slip.paidOn,
          days: line.calcMode === 'days_rate' ? line.days : null,
          wages: line.base,
          allowances: line.claims,
          gross: line.gross,
          advanceCut: line.recovery,
          deductions: line.deductions,
          net: line.net,
          paidNow: line.paid,
          stillDue: line.due,
        },
        {
          title: x.payslipTitle,
          employee: x.payslipEmployee,
          period: x.payslipPeriod,
          paidOn: x.payslipPaidOn,
          days: x.payslipDays,
          wages: x.payslipWages,
          allowances: x.payslipAllowances,
          gross: x.payslipGross,
          advanceCut: x.payslipAdvanceCut,
          deductions: x.payslipDeductions,
          net: x.payslipNet,
          paidNow: x.payslipPaidNow,
          stillDue: x.payslipStillDue,
          footer: x.payslipFooter,
        },
        {
          money: fmt,
          date: (iso) => date.format(new Date(`${iso}T00:00:00Z`)),
          lang: locale,
          rtl: isRtlLanguage(language),
        },
      ),
    );
  };

  const toggle = <T,>(set: Set<T>, v: T): Set<T> => {
    const next = new Set(set);
    if (!next.delete(v)) next.add(v);
    return next;
  };

  const record = async (): Promise<void> => {
    if (chosen.length === 0) return;
    setBusy(true);
    setError(null);
    // The server takes one period and up to 100 people per run: split into runs, each with its own id.
    const chunks = planWageRuns(chosen, (id) => periodOf(id)?.start);
    try {
      const result = await sendWageRuns(
        chunks,
        async (chunk) => {
          const runId = runIds.current.get(chunk.key) ?? crypto.randomUUID();
          runIds.current.set(chunk.key, runId);
          await actions.payWages({
            runId,
            periodStart: chunk.periodStart,
            periodEnd: end,
            paidOn: todayIso(),
            lines: chunk.lines.map((l) => {
              // The wage base (not folded bata) is divided evenly; the first sites take any remainder.
              const picked = pickedFor(l.memberId);
              const lineKey = `${chunk.periodStart}:${l.memberId}`;
              const paymentEntryId = lineIds.current.get(lineKey) ?? crypto.randomUUID();
              lineIds.current.set(lineKey, paymentEntryId);
              paidIds.current.set(lineKey, paymentEntryId);
              return {
                paymentEntryId,
                memberId: l.memberId,
                ...wageSiteSplit(l.base, picked),
                fundingManagerId: view.isManager ? (view.me?.id ?? null) : null,
                calcMode: l.calcMode as WageMode,
                days: l.days,
                rateMinor: l.rateMinor?.toString() ?? null,
                fixedMinor: l.fixedMinor?.toString() ?? null,
                claimIds: l.claimIds,
                expectedGrossMinor: l.gross.toString(),
                expectedRecoveryMinor: l.recovery.toString(),
                expectedNetMinor: l.net.toString(),
                note: null,
                ...wageLinePayload(l),
              };
            }),
          });
          runIds.current.delete(chunk.key);
          for (const l of chunk.lines) lineIds.current.delete(`${chunk.periodStart}:${l.memberId}`);
        },
        (n, total) =>
          setProgress(
            total > 1 && n < total ? fillText(s.wagesProgress, { n: n + 1, total }) : null,
          ),
      );
      // Slips for every line that landed, even when a later chunk failed.
      const paidLines = new Set<unknown>(result.paid);
      const paidOn = todayIso();
      setSlips((prev) => {
        const next = new Map(prev);
        for (const chunk of chunks)
          for (const l of chunk.lines) {
            if (!paidLines.has(l)) continue;
            const id = paidIds.current.get(`${chunk.periodStart}:${l.memberId}`);
            if (id)
              next.set(id, {
                id,
                memberId: l.memberId,
                line: l,
                start: chunk.periodStart,
                end,
                paidOn,
              });
          }
        return next;
      });
      if (result.unpaid.length > 0) {
        // Who is still unpaid; pressing pay again offers only them (the paid ones are not due any more).
        const names = result.unpaid.map((u) =>
          memberName(
            view.members.find((m) => m.id === u.line.memberId),
            'Someone',
          ),
        );
        setError(
          friendlyError(result.unpaid[0]?.error, 'web.company.wages', {
            fallback: s.couldNotSave,
          }) +
            ' ' +
            fillText(s.wagesPartial, {
              paid: result.paid.length,
              left: names.length,
              names: names.slice(0, 5).join(', ') + (names.length > 5 ? ' …' : ''),
            }),
        );
        return;
      }
      setDone(true);
    } finally {
      setProgress(null);
      setBusy(false);
    }
  };

  // Finish a part payment: pay all the wages still due to one person, without opening a new period.
  const dueIds = useRef(new Map<string, string>());
  const payDue = async (memberId: string): Promise<void> => {
    const due = dueOf(memberId);
    if (due <= 0n || busy) return;
    const key = `${memberId}|${due}`;
    const entryId = dueIds.current.get(key) ?? crypto.randomUUID();
    dueIds.current.set(key, entryId);
    setBusy(true);
    setError(null);
    try {
      await actions.payWageDue({
        entryId,
        memberId,
        amountMinor: due.toString(),
        paidOn: todayIso(),
        note: null,
      });
      dueIds.current.delete(key);
    } catch (e) {
      setError(friendlyError(e, 'web.company.wages', { fallback: s.couldNotSave }));
    } finally {
      setBusy(false);
    }
  };

  const saveRate = async (): Promise<void> => {
    const minor = parseMinorInput(rateText, currency);
    const target = rateFor;
    if (!target || minor <= 0n || busy) return;
    setError(null);
    setBusy(true);
    try {
      await employee.setRate({
        memberId: target,
        dailyRateMinor: minor.toString(),
        payType: 'daily',
        payAmountMinor: minor.toString(),
      });
      setRateFor(null);
      setRateText('');
    } catch (e) {
      setError(friendlyError(e, 'web.company.wages', { fallback: s.couldNotSave }));
    } finally {
      setBusy(false);
    }
  };

  const statusLabel: Record<Status, string> = {
    present: s.wagesPresent,
    leave: s.wagesLeave,
    absent: s.wagesAbsent,
  };

  return (
    <CompanyFrame groupId={groupId}>
      <div className="app-body">
        <div className="app-main">
          <div className="page-head">
            <h1>{s.wagesTitle}</h1>
            <p>{s.wagesSubtitle}</p>
          </div>
          {!view.ready ? (
            <SkeletonRows />
          ) : (
            <>
              <div className="tabs" role="group" aria-label={s.wagesTitle}>
                {(
                  [
                    ['week', s.periodThisWeek],
                    ['last', s.periodLastWeek],
                    ['month', s.periodMonth],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className="tab"
                    aria-pressed={span === value}
                    onClick={() => {
                      setDone(false);
                      setSpan(value);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p>
                {start} – {end}
              </p>
              <div className="card">
                <p>
                  {s.wagesTeam}: {people.length} · {s.wagesWorkingDays}: {workingDays} ·{' '}
                  {s.wagesTotal}: {fmt(totalWages)}
                </p>
              </div>
              <p>{s.wageRuleNote}</p>
              {error ? <p role="alert">{error}</p> : null}

              {people.length === 0 ? (
                <>
                  <p>{s.wagesNoTeam}</p>
                  {view.isOwner ? (
                    <Link className="btn brand" href={`/g/${groupId}/invite`}>
                      {x.invite}
                    </Link>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="tabs" role="group" aria-label={s.wagesAll}>
                    {(['all', 'present', 'leave', 'absent'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        className="tab"
                        aria-pressed={filter === f}
                        onClick={() => setFilter(f)}
                      >
                        {f === 'all' ? s.wagesAll : statusLabel[f]} ({countOf(f)})
                      </button>
                    ))}
                  </div>
                  <div className="card">
                    {shown.map((m) => {
                      const paid = !periodOf(m.id);
                      const row = terms[m.id] ?? defaultRow(m.id);
                      const line = lines.find((l) => l.memberId === m.id);
                      const ticked = !!line && !skipped.has(m.id);
                      const isOpen = open.has(m.id) && !paid;
                      const name = memberName(m, 'Someone');
                      const patch = (next: Partial<Row>): void => {
                        setDone(false);
                        setTerms((cur) => ({ ...cur, [m.id]: { ...row, ...next } }));
                      };
                      return (
                        <div key={m.id} style={{ opacity: paid ? 0.5 : 1 }}>
                          <label>
                            <input
                              type="checkbox"
                              checked={paid ? true : ticked}
                              disabled={paid || !line}
                              onChange={() => {
                                setDone(false);
                                setSkipped((cur) => toggle(cur, m.id));
                              }}
                            />{' '}
                            <strong>{name}</strong> · {statusLabel[statuses.get(m.id) ?? 'absent']}{' '}
                            ·{' '}
                            {row.mode === 'days_rate'
                              ? s.wagesDailyTag
                              : row.mode === 'hours_rate'
                                ? s.wagesHours
                                : row.mode === 'qty_rate'
                                  ? s.wagesPerPiece
                                  : row.mode === 'fixed_monthly'
                                    ? s.wagesMonthly
                                    : s.wagesFixedTag}{' '}
                            · {paid ? s.wagesPaid : line ? fmt(line.paid) : '—'}
                            {line && !paid
                              ? ` (${
                                  (line.calcMode === 'days_rate'
                                    ? fillText(s.wagesRateTimesDays, {
                                        rate: fmt(line.rateMinor ?? 0n),
                                        n: line.days ?? '',
                                      })
                                    : line.calcMode === 'hours_rate'
                                      ? fillText(s.wagesHoursTimes, {
                                          rate: fmt(line.rateMinor ?? 0n),
                                          n: line.hours ?? '',
                                        })
                                      : line.calcMode === 'qty_rate'
                                        ? fillText(s.wagesPiecesTimes, {
                                            rate: fmt(line.rateMinor ?? 0n),
                                            n: line.qty ?? '',
                                            unit: line.unitLabel ?? '',
                                          })
                                        : s.wagesFixedTag) +
                                  (line.otHours
                                    ? fillText(s.wagesOtPlus, { ot: line.otHours })
                                    : '')
                                })`
                              : ''}
                          </label>{' '}
                          {paid && slipFor(m.id) ? (
                            <button
                              type="button"
                              className="btn soft"
                              onClick={() => downloadSlip(m, slipFor(m.id)!)}
                            >
                              {x.shareSlip}
                            </button>
                          ) : null}{' '}
                          <Link className="btn soft" href={`/c/${groupId}/statement/${m.id}`}>
                            {x.payHistory}
                          </Link>{' '}
                          {paid && dueOf(m.id) > 0n ? (
                            <button
                              type="button"
                              className="btn soft"
                              disabled={busy}
                              onClick={() => void payDue(m.id)}
                            >
                              {fillText(s.wagesPayDue, { amount: fmt(dueOf(m.id)) })}
                            </button>
                          ) : null}
                          {paid ? null : (
                            <button
                              type="button"
                              className="btn soft"
                              aria-expanded={isOpen}
                              onClick={() => setOpen((cur) => toggle(cur, m.id))}
                            >
                              {isOpen ? '−' : '+'}
                            </button>
                          )}
                          {isOpen ? (
                            <div>
                              {line ? (
                                <p>
                                  {[
                                    fillText(s.wagesGross, { amount: fmt(line.base) }),
                                    line.claims > 0n
                                      ? fillText(s.wagesBataIn, { amount: fmt(line.claims) })
                                      : null,
                                    line.recovery > 0n
                                      ? fillText(s.wagesAdvanceCut, { amount: fmt(line.recovery) })
                                      : null,
                                    line.carry > 0n
                                      ? fillText(s.wagesAdvanceLeft, { amount: fmt(line.carry) })
                                      : null,
                                    line.due > 0n
                                      ? fillText(s.wagesDueTag, { amount: fmt(line.due) })
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              ) : null}
                              {line && sites.length > 0 ? (
                                <div>
                                  <span>{s.wagesSites}: </span>
                                  {sites.map((site) => {
                                    const picked = pickedFor(m.id);
                                    const on = picked.includes(site.id);
                                    return (
                                      <label key={site.id}>
                                        <input
                                          type="checkbox"
                                          checked={on}
                                          onChange={() =>
                                            setSplit((cur) => ({
                                              ...cur,
                                              [m.id]: on
                                                ? picked.filter((id) => id !== site.id)
                                                : [...picked, site.id],
                                            }))
                                          }
                                        />{' '}
                                        {site.name}{' '}
                                      </label>
                                    );
                                  })}
                                </div>
                              ) : null}
                              {rateOf(m.id) === 0n && row.mode === 'days_rate' ? (
                                <button
                                  type="button"
                                  className="btn soft"
                                  onClick={() => {
                                    setRateText('');
                                    setRateFor(m.id);
                                  }}
                                >
                                  {s.setDailyRate}
                                </button>
                              ) : null}
                              <select
                                value={row.mode}
                                aria-label={s.wagesTitle}
                                onChange={(e) => patch({ mode: e.target.value as WageMode })}
                              >
                                <option value="days_rate">{s.wagesDays}</option>
                                <option value="hours_rate">{s.wagesHours}</option>
                                <option value="qty_rate">{s.wagesPerPiece}</option>
                                <option value="fixed_weekly">{s.wagesFixedAmount}</option>
                                <option value="fixed_monthly">{s.wagesMonthly}</option>
                              </select>{' '}
                              {(
                                [
                                  ['days_rate', 'days', s.wagesDays],
                                  ['hours_rate', 'hours', s.wagesHours],
                                  ['qty_rate', 'qty', s.wagesQuantity],
                                  ['fixed_weekly', 'fixed', s.wagesFixedAmount],
                                  ['fixed_monthly', 'fixed', s.wagesMonthly],
                                  ['hours_rate', 'rate', s.wagesRateField],
                                  ['qty_rate', 'rate', s.wagesRateField],
                                  ['all', 'otHours', s.wagesOtHours],
                                  ['all', 'otRate', s.wagesOtRate],
                                  [
                                    'all',
                                    'recovery',
                                    fillText(s.wagesRecovery, {
                                      max: fmt(outstandingAdvance(view.entries, m.id, end)),
                                    }),
                                  ],
                                  ['all', 'rounding', s.wagesRound],
                                  ['all', 'payNow', s.wagesPayNow],
                                ] as const
                              )
                                .filter(
                                  ([mode, key]) =>
                                    (mode === 'all' || mode === row.mode) &&
                                    (key !== 'recovery' ||
                                      outstandingAdvance(view.entries, m.id, end) > 0n),
                                )
                                .map(([mode, key, label]) => (
                                  <input
                                    key={`${mode}-${key}`}
                                    inputMode="decimal"
                                    value={row[key]}
                                    placeholder={label}
                                    aria-label={label}
                                    onChange={(e) =>
                                      patch({
                                        [key]:
                                          key === 'rounding'
                                            ? e.target.value.replace(/[^0-9.+\-\u2212]/g, '')
                                            : normaliseDecimalInput(e.target.value),
                                      } as Partial<Row>)
                                    }
                                  />
                                ))}
                              {row.mode === 'qty_rate' ? (
                                <input
                                  value={row.unit}
                                  maxLength={20}
                                  placeholder={s.wagesUnit}
                                  aria-label={s.wagesUnit}
                                  onChange={(e) => patch({ unit: e.target.value })}
                                />
                              ) : null}
                              {row.deductions.map((d, i) => (
                                <div key={i}>
                                  <input
                                    value={d.label}
                                    maxLength={40}
                                    placeholder={s.wagesDeductionFor}
                                    aria-label={s.wagesDeductionFor}
                                    onChange={(e) =>
                                      patch({
                                        deductions: row.deductions.map((x, j) =>
                                          j === i ? { ...x, label: e.target.value } : x,
                                        ),
                                      })
                                    }
                                  />{' '}
                                  <input
                                    inputMode="decimal"
                                    value={d.amount}
                                    placeholder={s.wagesDeductionAmount}
                                    aria-label={s.wagesDeductionAmount}
                                    onChange={(e) =>
                                      patch({
                                        deductions: row.deductions.map((x, j) =>
                                          j === i
                                            ? {
                                                ...x,
                                                amount: normaliseDecimalInput(e.target.value),
                                              }
                                            : x,
                                        ),
                                      })
                                    }
                                  />
                                </div>
                              ))}
                              {row.deductions.length < 5 ? (
                                <button
                                  type="button"
                                  className="btn soft"
                                  onClick={() =>
                                    patch({
                                      deductions: [...row.deductions, { label: '', amount: '' }],
                                    })
                                  }
                                >
                                  {s.wagesAddDeduction}
                                </button>
                              ) : null}
                              {dueOf(m.id) > 0n ? (
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={row.includeDue}
                                    onChange={() => patch({ includeDue: !row.includeDue })}
                                  />{' '}
                                  {fillText(s.wagesDueIn, { amount: fmt(dueOf(m.id)) })}
                                </label>
                              ) : null}
                              {badIds.has(m.id) || (!!termMap.get(m.id) && !line) ? (
                                <p role="alert">{s.wagesLineInvalid}</p>
                              ) : null}
                              {rateFor === m.id ? (
                                <div>
                                  <label>
                                    {s.rateTitle}{' '}
                                    <input
                                      inputMode="decimal"
                                      value={rateText}
                                      onChange={(e) =>
                                        setRateText(normaliseDecimalInput(e.target.value))
                                      }
                                    />
                                  </label>{' '}
                                  <button
                                    type="button"
                                    className="btn brand"
                                    onClick={() => void saveRate()}
                                  >
                                    {s.saveRate}
                                  </button>{' '}
                                  <button
                                    type="button"
                                    className="btn soft"
                                    onClick={() => setRateFor(null)}
                                  >
                                    {s.cancel}
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {done ? (
                    <p role="status">{s.wagesDone}</p>
                  ) : (
                    <div className="card">
                      <p>
                        {fillText(s.wagesSelected, { n: chosen.length })} · {s.wagesTotalPayout}:{' '}
                        <strong>{fmt(totals.paid)}</strong>
                      </p>
                      <button
                        type="button"
                        className="btn brand"
                        disabled={chosen.length === 0 || busy}
                        onClick={() => void record()}
                      >
                        {busy ? (progress ?? s.wagesRecording) : s.wagesPayAction}
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </CompanyFrame>
  );
}
