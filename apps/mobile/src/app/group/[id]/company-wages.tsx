/**
 * Pay wages: one compact list for a period. Per person: days x daily rate (or a fixed
 * amount), plus bata owed, less any advance still to recover (never more than the
 * wage, the rest carries to the next time) = what to pay. Tick who to pay and record
 * it in one tap. One run id makes a retry safe; a person already paid for the period
 * is shown as paid and cannot be ticked, so the server never has to refuse.
 */

import { SuspendedGate } from '@/components/company/SuspendedBanner';
import { useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';

import {
  attendanceHoursText,
  buildWageRun,
  format,
  minorUnitScale,
  money,
  nextWagePeriod,
  outstandingAdvance,
  payToSave,
  rowTerms,
  startingRow,
  parseMinorInput,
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
import { WageRowEditor } from '@/components/company/WageRowEditor';
import { usePayRule, workedDaysText } from '@/data/companyCalendar';
import { Button, Chip, Screen, Text, iconSize, isRtlLayout, useTheme } from '@waves/ui';
import { teamWorkingDays, wageStatus, type WageStatus } from '@/lib/wageStatusPure';

import { PersonAvatar } from '@/components/PersonAvatar';
import {
  DoneMoment,
  ScenicBody,
  ScenicHeader,
  StandardCard,
  useGlass,
  ValueTick,
} from '@/components/standard';
import { sharePayslipPdf } from '@/lib/payslipPdf';
import { syncedSlip, type SlipKey } from '@/lib/payslipSlip';
import { useGroupPhotoUrl } from '@/components/GroupPhoto';
import { useGroup } from '@/data/hooks';
import { EditTextSheet } from '@/components/EditTextSheet';
import {
  useCompanyEntries,
  useCompanyProjectMembers,
  useCompanyProjects,
  usePayWageDue,
  usePayWages,
  useSetCompanyRate,
} from '@/data/companyEntries';
import { DateField } from '@/components/goals/DateField';
import { SkeletonList } from '@/components/Skeletons';
import { dateFrom, showDate } from '@/lib/expenseDay';
import { todayIso } from '@/data/personal';
import { useAttendance } from '@/data/companyWorkday';
import { displayName, isGhost } from '@/data/types';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { StatusScrollView } from '@/components/standard/StatusScrollView';

type Span = 'week' | 'last' | 'month';
type Filter = 'all' | WageStatus;

function shiftDay(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000) + 1;
}
function spanRange(span: Span, today: string): { start: string; end: string } {
  if (span === 'week') return { start: shiftDay(today, -6), end: today };
  if (span === 'last') return { start: shiftDay(today, -13), end: shiftDay(today, -7) };
  return { start: `${today.slice(0, 8)}01`, end: today };
}

/** "Oct 27 – Nov 2" in the viewer's language. */
function rangeLabel(start: string, end: string, locale: string): string {
  const f = (iso: string): string =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  return `${f(start)} – ${f(end)}`;
}

function IconCircle({
  name,
  tint,
  color,
  size = 36,
}: {
  name: keyof typeof Ionicons.glyphMap;
  tint: string;
  color: string;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: tint,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={name} size={iconSize.lg} color={color} />
    </View>
  );
}

/** What a paid row needs to print its slip. */
interface Slip extends SlipKey {
  readonly line: ReturnType<typeof buildWageRun>[number];
  readonly paidOn: string;
}

function CompanyWagesScreenInner() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const view = useCompanyEntries(groupId);
  const pay = usePayWages(groupId);
  const payDueMut = usePayWageDue(groupId);
  // One id per (person, amount): a retry after a dropped connection replays instead of paying twice.
  const dueIds = useRef(new Map<string, string>());
  const { confirm } = useDialog();
  const toast = useToast();
  const setRate = useSetCompanyRate(groupId);
  const sites = useCompanyProjects(groupId).filter((p) => !p.archived_at);
  const onSites = useCompanyProjectMembers(groupId);
  // Sites a person's wage is divided across this run (empty = not allocated to a site).
  const [split, setSplit] = useState<Record<string, string[]>>({});
  // Until chosen, a person on exactly one site is paid to that site.
  const pickedFor = (memberId: string): string[] => {
    const own = onSites.get(memberId) ?? [];
    return (split[memberId] ?? (own.length === 1 ? own : [])).filter((id) =>
      sites.some((s) => s.id === id),
    );
  };
  // The daily rate is asked here, the first time wages need it, not in a settings screen.
  const [rateFor, setRateFor] = useState<string | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const currency = view.currency as CurrencyCode;
  const fmt = (minor: bigint): string => format(money(minor, currency), { locale });

  const [span, setSpan] = useState<Span>('week');
  const { start, end } = spanRange(span, todayIso());
  const [terms, setTerms] = useState<Record<string, WageRow>>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [done, setDone] = useState(false);
  // The people paid in the run just finished, so each paid row can offer their slip.
  const [slips, setSlips] = useState<ReadonlyMap<string, Slip>>(new Map());
  const [paidOn, setPaidOn] = useState(todayIso());
  const [paidTotal, setPaidTotal] = useState(0n);
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const glass = useGlass();
  // One id per run (keyed by its first day): a retry after a dropped connection replays instead of paying twice.
  const runIds = useRef(new Map<string, string>());
  // A line keeps its payment id across retries too: the server replays a run only when its lines are identical.
  const lineIds = useRef(new Map<string, string>());
  // The payment entry id of each line sent in this run, kept after the run for its slips.
  const paidIds = useRef(new Map<string, string>());
  const [progress, setProgress] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  // Someone who left is paid their last wages: only up to their last working day, and only
  // while it is recent and not yet paid (the owner, or the manager of their team).
  const lastDayOf = (m: { left_at: string | null; employment_ended_on?: string | null }) =>
    m.left_at && m.employment_ended_on && m.employment_ended_on >= shiftDay(todayIso(), -60)
      ? m.employment_ended_on
      : null;
  const people = view.members.filter(
    (m) =>
      // The server pays members only (waves_company_wage_pay rejects any other role).
      m.role === 'member' &&
      (m.left_at
        ? !!lastDayOf(m) &&
          (view.isOwner || (view.isManager && m.manager_id === view.me?.id)) &&
          (nextWagePeriod(view.entries, m.id, shiftDay(lastDayOf(m)!, -6), lastDayOf(m)!) !==
            null ||
            wageDueOutstanding(view.entries, m.id) > 0n)
        : view.manageableIds.has(m.id)),
  );
  // Each person is paid up to `end`, or to their last working day if they left earlier.
  const endOf = (memberId: string): string => {
    const last = lastDayOf(people.find((p) => p.id === memberId) ?? { left_at: null });
    return last && last < end ? last : end;
  };
  const periodOf = (memberId: string) =>
    nextWagePeriod(
      view.entries,
      memberId,
      endOf(memberId) < start ? shiftDay(endOf(memberId), -6) : start,
      endOf(memberId),
    );
  const startOf = (memberId: string): string => periodOf(memberId)?.start ?? start;
  const rateOf = (memberId: string): bigint => {
    const m = people.find((p) => p.id === memberId);
    return m?.daily_rate_minor ? BigInt(m.daily_rate_minor) : (view.defaultRateMinor ?? 0n);
  };

  // Days come from attendance for this period (present = 1, half = 0.5) until the person is edited.
  const attendance = useAttendance(groupId);
  const rule = usePayRule(groupId);
  // The person's saved pay type decides how the row starts; attendance fills days, hours and overtime.
  const defaultRow = (memberId: string): WageRow => {
    const m = people.find((p) => p.id === memberId);
    const from = startOf(memberId);
    const h = attendanceHoursText(attendance.values(), memberId, from, endOf(memberId));
    return startingRow({
      saved: {
        payType: m?.pay_type,
        payAmountMinor: m?.pay_amount_minor,
        hourlyRateMinor: m?.hourly_rate_minor,
        otRateMinor: m?.ot_rate_minor,
      },
      dailyRate: rateOf(memberId),
      currency,
      periodDays: daysBetween(from, endOf(memberId)),
      daysText: workedDaysText(attendance.values(), memberId, from, endOf(memberId), rule),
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
  }, [terms, view.entries, people.length, start, end, attendance, rule]);

  const statusOf = (memberId: string): WageStatus =>
    wageStatus(
      memberId,
      workedDaysText(attendance.values(), memberId, startOf(memberId), endOf(memberId), rule),
      rule.leave,
      startOf(memberId),
      endOf(memberId),
    );
  const statuses = new Map(people.map((m) => [m.id, statusOf(m.id)] as const));
  const countOf = (f: Filter): number =>
    f === 'all' ? people.length : people.filter((m) => statuses.get(m.id) === f).length;
  // Nobody marked in this period: Present/Absent would be a guess, so the chips and filter stay hidden.
  const teamIds = new Set(people.map((m) => m.id));
  const marked = [...attendance.values()].some(
    (m) => teamIds.has(m.memberId) && m.day >= start && m.day <= end,
  );
  const shown = people.filter((m) => !marked || filter === 'all' || statuses.get(m.id) === filter);
  const lines = buildWageRun(view.entries, termMap, endOf, minorUnitScale(currency));
  // Only people in the current filter are paid, so nobody is paid out of sight.
  const visible = new Set(shown.map((m) => m.id));
  const chosen = lines.filter((l) => !skipped.has(l.memberId) && visible.has(l.memberId));
  const totals = wageRunTotals(chosen);

  const { group } = useGroup(groupId);
  const logoUrl = useGroupPhotoUrl(group.data?.photo_path);
  // A slip only for a payment made now, in the period on screen, once it has reached the server.
  const slipFor = (memberId: string) => syncedSlip(slips, memberId, { start, end }, view.entries);
  const shareSlip = async (m: (typeof people)[number], slip: Slip): Promise<void> => {
    const { line } = slip;
    try {
      const shared = await sharePayslipPdf(
        {
          companyName: view.name,
          logoUrl,
          employeeName: displayName(m, null, null, t.misc.someone),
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
          title: t.company.payslipTitle,
          employee: t.company.payslipEmployee,
          period: t.company.payslipPeriod,
          paidOn: t.company.payslipPaidOn,
          days: t.company.payslipDays,
          wages: t.company.payslipWages,
          allowances: t.company.payslipAllowances,
          gross: t.company.payslipGross,
          advanceCut: t.company.payslipAdvanceCut,
          deductions: t.company.payslipDeductions,
          net: t.company.payslipNet,
          paidNow: t.company.payslipPaidNow,
          stillDue: t.company.payslipStillDue,
          footer: t.company.payslipFooter,
        },
        { money: fmt, date: (iso) => showDate(iso, locale), lang: locale, rtl: isRtlLayout() },
      );
      if (!shared) toast.show(t.groupExport.exportFailed, 'negative');
    } catch (caught) {
      toast.show(friendlyError(caught, t.groupExport.exportFailed, 'company.payslip'), 'negative');
    }
  };

  const record = async (): Promise<void> => {
    if (chosen.length === 0) return;
    // A bulk money write: say who and how much first, and who the filter leaves out.
    const hidden = lines.filter((l) => !skipped.has(l.memberId) && !visible.has(l.memberId)).length;
    const ok = await confirm({
      title: fill(t.company.wagesConfirmTitle, {
        n: String(chosen.length),
        amount: fmt(totals.paid),
      }),
      body: hidden > 0 ? fill(t.company.wagesConfirmHidden, { n: String(hidden) }) : undefined,
      confirmLabel: t.company.wagesPayAction,
    });
    if (!ok || paying) return;
    // The server takes one period and up to 100 people per run: split into runs, each with its own id.
    const chunks = planWageRuns(
      chosen,
      (id) => periodOf(id)?.start,
      undefined,
      (id) => periodOf(id)?.end,
    );
    setPaying(true);
    try {
      const result = await sendWageRuns(
        chunks,
        async (chunk) => {
          const runId = runIds.current.get(chunk.key) ?? randomUUID();
          runIds.current.set(chunk.key, runId);
          await pay.mutateAsync({
            runId,
            periodStart: chunk.periodStart,
            periodEnd: chunk.periodEnd ?? end,
            paidOn,
            lines: chunk.lines.map((l) => {
              // The wage base (not folded bata) is divided evenly; the first sites take any remainder.
              const picked = pickedFor(l.memberId);
              const lineKey = `${chunk.periodStart}:${l.memberId}`;
              const paymentEntryId = lineIds.current.get(lineKey) ?? randomUUID();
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
            total > 1 && n < total ? fill(t.company.wagesProgress, { n: n + 1, total }) : null,
          ),
      );
      if (result.unpaid.length > 0) {
        // Who is still unpaid, by name; paying again sends only them (the paid ones are not offered).
        const names = result.unpaid.map((u) => {
          const m = view.members.find((x) => x.id === u.line.memberId);
          return m ? displayName(m, null, null, t.misc.someone) : t.misc.someone;
        });
        toast.show(
          fill(t.company.wagesPartial, {
            paid: result.paid.length,
            left: names.length,
            names: names.slice(0, 5).join(', ') + (names.length > 5 ? ' …' : ''),
          }),
          'negative',
        );
        return;
      }
      setPaidTotal(totals.paid);
      setSlips((prev) => {
        const next = new Map(prev);
        for (const chunk of chunks)
          for (const l of chunk.lines) {
            const id = paidIds.current.get(`${chunk.periodStart}:${l.memberId}`);
            if (id)
              next.set(id, {
                id,
                memberId: l.memberId,
                line: l,
                start: chunk.periodStart,
                end: chunk.periodEnd ?? end,
                paidOn,
              });
          }
        return next;
      });
      setDone(true);
    } catch (caught) {
      toast.show(friendlyError(caught, t.company.couldNotSave, 'company.wages'), 'negative');
    } finally {
      setProgress(null);
      setPaying(false);
    }
  };

  // Finish a part payment: pay all the wages still due to one person, without opening a new period.
  const payDue = async (memberId: string): Promise<void> => {
    const due = dueOf(memberId);
    if (due <= 0n || payDueMut.isPending) return;
    const ok = await confirm({
      title: fill(t.company.wagesPayDue, { amount: fmt(due) }),
      confirmLabel: t.company.wagesPayAction,
    });
    if (!ok) return;
    const key = `${memberId}|${due}`;
    const entryId = dueIds.current.get(key) ?? randomUUID();
    dueIds.current.set(key, entryId);
    try {
      await payDueMut.mutateAsync({
        entryId,
        memberId,
        amountMinor: due.toString(),
        paidOn,
        note: null,
      });
      dueIds.current.delete(key);
    } catch (caught) {
      toast.show(friendlyError(caught, t.company.couldNotSave, 'company.wages'), 'negative');
    }
  };

  const workingDays = teamWorkingDays(attendance.values(), teamIds, start, end);
  const totalWages = lines.reduce((sum, l) => sum + l.paid, 0n);
  const statusLook = (s: WageStatus) =>
    s === 'present'
      ? {
          fg: theme.color.positive,
          bg: theme.color.positiveSoft,
          icon: 'checkmark-circle' as const,
          label: t.company.wagesPresent,
        }
      : s === 'leave'
        ? {
            fg: theme.color.warning,
            bg: theme.color.warningSoft,
            icon: 'time' as const,
            label: t.company.wagesLeave,
          }
        : {
            fg: theme.color.negative,
            bg: theme.color.negativeSoft,
            icon: 'close-circle' as const,
            label: t.company.wagesAbsent,
          };
  const toggle = <T,>(set: Set<T>, v: T): Set<T> => {
    const next = new Set(set);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    return next;
  };
  const cardStyle = {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.sm,
    padding: theme.spacing.md,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface,
  };

  return (
    <Screen edges={[]}>
      <StatusScrollView
        contentContainerStyle={{ paddingBottom: clearance + 112 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <ScenicHeader
          title={t.company.wagesSheetTitle}
          wide
          identity={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: theme.radius.lg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.color.surface,
                }}
              >
                <Ionicons name="people" size={24} color={theme.color.brand} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  variant="heading"
                  numberOfLines={1}
                  style={{ fontSize: 22, fontWeight: '800' }}
                >
                  {t.company.wagesSheetTitle}
                </Text>
                <Text variant="micro" numberOfLines={1}>
                  {t.company.wagesSubtitle}
                </Text>
              </View>
            </View>
          }
        >
          <View style={{ flexDirection: 'row', gap: theme.spacing.sm, flex: 1 }}>
            {(
              [
                ['week', t.company.periodThisWeek],
                ['last', t.company.periodLastWeek],
                ['month', t.company.periodMonth],
              ] as const
            ).map(([value, label]) => {
              const on = span === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    setDone(false);
                    setSpan(value);
                  }}
                  style={{
                    flex: on ? 1.6 : 1,
                    minHeight: 44,
                    borderRadius: theme.radius.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: theme.spacing.sm,
                    backgroundColor: on ? theme.color.selectedFill : glass,
                  }}
                >
                  <Text
                    variant="caption"
                    numberOfLines={1}
                    style={{
                      fontWeight: '700',
                      color: on ? theme.color.onSelectedFill : theme.color.textMuted,
                    }}
                  >
                    {label}
                  </Text>
                  {on ? (
                    <Text
                      variant="micro"
                      numberOfLines={1}
                      style={{ color: theme.color.onSelectedFill }}
                    >
                      {rangeLabel(start, end, locale)}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </ScenicHeader>
        <ScenicBody>
          <StandardCard>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
              {(
                [
                  [
                    'people',
                    theme.color.brandSoft,
                    theme.color.brand,
                    String(people.length),
                    t.company.wagesTeam,
                  ],
                  [
                    'calendar',
                    theme.color.positiveSoft,
                    theme.color.positive,
                    String(workingDays),
                    t.company.wagesWorkingDays,
                  ],
                  [
                    'wallet',
                    theme.color.brandSoft,
                    theme.color.brand,
                    fmt(totalWages),
                    t.company.wagesTotal,
                  ],
                ] as const
              ).map(([icon, tint, color, value, label], i) => (
                <View
                  key={label}
                  style={{
                    flex: i === 2 ? 1.5 : 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.sm,
                    minWidth: 0,
                  }}
                >
                  <IconCircle name={icon} tint={tint} color={color} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      variant="body"
                      numberOfLines={1}
                      style={{ fontWeight: '800', fontSize: 16 }}
                    >
                      {value}
                    </Text>
                    <Text variant="micro" tone="muted" numberOfLines={1}>
                      {label}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </StandardCard>
          <View
            style={{
              flexDirection: 'row',
              gap: theme.spacing.sm,
              padding: theme.spacing.md,
              borderRadius: theme.radius.lg,
              backgroundColor: theme.color.brandSoft,
            }}
          >
            <Ionicons
              name="information-circle-outline"
              size={iconSize.lg}
              color={theme.color.brand}
            />
            <Text variant="caption" style={{ flex: 1 }}>
              {t.calendar.wageRuleNote}
            </Text>
          </View>
          {!view.ready ? (
            <SkeletonList rows={4} />
          ) : people.length === 0 ? (
            <View style={{ gap: theme.spacing.sm, alignItems: 'flex-start' }}>
              <Text variant="body" tone="muted">
                {t.company.wagesNoTeam}
              </Text>
              {view.isOwner ? (
                <Button
                  label={t.company.qaInvite}
                  onPress={() => router.push(`/group/${groupId}/invite`)}
                />
              ) : null}
            </View>
          ) : (
            <>
              <StandardCard style={{ paddingHorizontal: theme.spacing.md }}>
                <DateField
                  label={t.company.wagesPayDate}
                  value={paidOn}
                  maximumDate={dateFrom(todayIso())}
                  text={`${t.company.wagesPayDate}: ${showDate(paidOn, locale)}`}
                  onChange={(day) => {
                    setDone(false);
                    setPaidOn(day);
                  }}
                />
              </StandardCard>
              {marked ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                    {(['all', 'present', 'leave', 'absent'] as const).map((f) => {
                      const on = filter === f;
                      const look = f === 'all' ? null : statusLook(f);
                      const label = `${f === 'all' ? t.company.wagesAll : look!.label} (${countOf(f)})`;
                      return (
                        <Pressable
                          hitSlop={{ top: 3, bottom: 3 }}
                          key={f}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          onPress={() => {
                            setDone(false);
                            setFilter(f);
                          }}
                          style={{
                            minHeight: 38,
                            paddingHorizontal: theme.spacing.md,
                            borderRadius: theme.radius.sm,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: theme.spacing.xs,
                            backgroundColor: on ? theme.color.brandSoft : glass,
                            borderWidth: 1,
                            borderColor: on ? theme.color.brand : 'transparent',
                          }}
                        >
                          {look ? (
                            <View
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: 4,
                                backgroundColor: look.fg,
                              }}
                            />
                          ) : null}
                          <Text
                            variant="caption"
                            style={{
                              fontWeight: '600',
                              color: on ? theme.color.brand : theme.color.text,
                            }}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
              ) : null}
              <StandardCard style={{ gap: 0 }}>
                {shown.map((m, idx) => {
                  const period = periodOf(m.id);
                  const paid = !period;
                  const row = terms[m.id] ?? defaultRow(m.id);
                  const line = lines.find((l) => l.memberId === m.id);
                  const ticked = !!line && !skipped.has(m.id);
                  const isOpen = open.has(m.id) && !paid;
                  const look = statusLook(statuses.get(m.id) ?? 'absent');
                  const name = displayName(m, null, null, t.misc.someone);
                  const patch = (next: Partial<typeof row>): void => {
                    setDone(false);
                    setTerms((cur) => ({ ...cur, [m.id]: { ...row, ...next } }));
                  };
                  return (
                    <View
                      key={m.id}
                      style={{
                        opacity: paid && !slipFor(m.id) ? 0.5 : 1,
                        paddingVertical: theme.spacing.sm,
                        borderTopWidth: idx === 0 ? 0 : 1,
                        borderTopColor: theme.color.border,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: theme.spacing.sm,
                        }}
                      >
                        {paid ? (
                          <Ionicons
                            name="checkmark-circle"
                            size={iconSize.xl}
                            color={theme.color.brand}
                          />
                        ) : (
                          <Pressable
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: ticked, disabled: !line }}
                            accessibilityLabel={name}
                            disabled={!line}
                            onPress={() => {
                              setDone(false);
                              setSkipped((cur) => toggle(cur, m.id));
                            }}
                            hitSlop={8}
                          >
                            <Ionicons
                              name={ticked ? 'checkbox' : 'square-outline'}
                              size={iconSize.xl}
                              color={ticked ? theme.color.brand : theme.color.textMuted}
                            />
                          </Pressable>
                        )}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ expanded: isOpen }}
                          accessibilityLabel={name}
                          onPress={() =>
                            paid
                              ? router.push(`/group/${groupId}/company-statement?member=${m.id}`)
                              : setOpen((cur) => toggle(cur, m.id))
                          }
                          style={{
                            flex: 1,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: theme.spacing.sm,
                            minHeight: 48,
                          }}
                        >
                          <PersonAvatar member={m} name={name} ghost={isGhost(m)} size={36} />
                          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                            <Text variant="body" numberOfLines={1} style={{ fontWeight: '600' }}>
                              {name}
                            </Text>
                            <View
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: theme.spacing.xs,
                              }}
                            >
                              {marked ? (
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 3,
                                    paddingHorizontal: 6,
                                    paddingVertical: 1,
                                    borderRadius: theme.radius.sm,
                                    backgroundColor: look.bg,
                                  }}
                                >
                                  <Ionicons name={look.icon} size={iconSize.xs} color={look.fg} />
                                  <Text
                                    variant="micro"
                                    style={{ color: look.fg, fontWeight: '600' }}
                                  >
                                    {look.label}
                                  </Text>
                                </View>
                              ) : null}
                              <View
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  gap: 3,
                                  paddingHorizontal: 6,
                                  paddingVertical: 1,
                                  borderRadius: theme.radius.sm,
                                  backgroundColor: theme.color.brandSoft,
                                }}
                              >
                                <Ionicons
                                  name={
                                    row.mode === 'days_rate'
                                      ? 'calendar-outline'
                                      : row.mode === 'hours_rate'
                                        ? 'time-outline'
                                        : row.mode === 'qty_rate'
                                          ? 'cube-outline'
                                          : 'document-text-outline'
                                  }
                                  size={iconSize.xs}
                                  color={theme.color.brand}
                                />
                                <Text
                                  variant="micro"
                                  style={{ color: theme.color.brand, fontWeight: '600' }}
                                >
                                  {row.mode === 'days_rate'
                                    ? t.company.wagesDailyTag
                                    : row.mode === 'hours_rate'
                                      ? t.company.wagesHours
                                      : row.mode === 'qty_rate'
                                        ? t.company.wagesPerPiece
                                        : row.mode === 'fixed_monthly'
                                          ? t.company.wagesMonthly
                                          : t.company.wagesFixedTag}
                                </Text>
                              </View>
                              {lastDayOf(m) ? (
                                <Text variant="micro" tone="muted" numberOfLines={1}>
                                  {fill(t.company.wagesLeftTag, {
                                    date: showDate(lastDayOf(m)!, locale),
                                  })}
                                </Text>
                              ) : null}
                              {dueOf(m.id) > 0n ? (
                                <Text variant="micro" style={{ color: theme.color.warning }}>
                                  {fill(t.company.wagesDueTag, { amount: fmt(dueOf(m.id)) })}
                                </Text>
                              ) : null}
                              {period && period.start !== start ? (
                                <Text
                                  variant="micro"
                                  tone="muted"
                                  numberOfLines={1}
                                  style={{ flexShrink: 1 }}
                                >
                                  {rangeLabel(period.start, period.end, locale)}
                                </Text>
                              ) : null}
                            </View>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text variant="body" style={{ fontWeight: '800' }}>
                              {line
                                ? fmt(line.paid)
                                : paid
                                  ? t.company.wagesPaidTag
                                  : t.company.wagesSetPay}
                            </Text>
                            {line ? (
                              <Text variant="micro" tone="muted" numberOfLines={2}>
                                {(line.calcMode === 'days_rate'
                                  ? fill(t.company.wagesRateTimesDays, {
                                      rate: fmt(line.rateMinor ?? 0n),
                                      n: line.days ?? '',
                                    })
                                  : line.calcMode === 'hours_rate'
                                    ? fill(t.company.wagesHoursTimes, {
                                        rate: fmt(line.rateMinor ?? 0n),
                                        n: line.hours ?? '',
                                      })
                                    : line.calcMode === 'qty_rate'
                                      ? fill(t.company.wagesPiecesTimes, {
                                          rate: fmt(line.rateMinor ?? 0n),
                                          n: line.qty ?? '',
                                          unit: line.unitLabel ?? '',
                                        })
                                      : t.company.wagesFixedTag) +
                                  (line.otHours
                                    ? fill(t.company.wagesOtPlus, { ot: line.otHours })
                                    : '') +
                                  // Net can read zero when the advance covers the wage: say why.
                                  (line.recovery > 0n
                                    ? ` · ${fill(t.company.wagesAdvanceCut, { amount: fmt(line.recovery) })}`
                                    : '')}
                              </Text>
                            ) : null}
                          </View>
                          {paid ? null : (
                            <Ionicons
                              name="chevron-forward"
                              size={iconSize.md}
                              color={theme.color.textMuted}
                              style={{ transform: [{ rotate: isOpen ? '90deg' : '0deg' }] }}
                            />
                          )}
                        </Pressable>
                      </View>
                      {paid && slipFor(m.id) ? (
                        <View style={{ paddingTop: theme.spacing.sm, alignItems: 'flex-start' }}>
                          <Chip
                            label={t.company.shareSlip}
                            onCard
                            onPress={() => void shareSlip(m, slipFor(m.id)!)}
                          />
                        </View>
                      ) : null}
                      {paid && dueOf(m.id) > 0n ? (
                        <View style={{ paddingTop: theme.spacing.sm, alignItems: 'flex-start' }}>
                          <Chip
                            label={fill(t.company.wagesPayDue, { amount: fmt(dueOf(m.id)) })}
                            onCard
                            onPress={() => void payDue(m.id)}
                          />
                        </View>
                      ) : null}
                      {isOpen ? (
                        <View style={{ gap: theme.spacing.sm, paddingTop: theme.spacing.sm }}>
                          <Pressable
                            accessibilityRole="link"
                            onPress={() =>
                              router.push(`/group/${groupId}/company-statement?member=${m.id}`)
                            }
                          >
                            <Text
                              variant="caption"
                              style={{ color: theme.color.brand, fontWeight: '600' }}
                            >
                              {t.company.wagesHistory}
                            </Text>
                          </Pressable>
                          {line ? (
                            <Text variant="caption" tone="muted" numberOfLines={2}>
                              {[
                                fill(t.company.wagesGross, { amount: fmt(line.base) }),
                                line.claims > 0n
                                  ? fill(t.company.wagesBataIn, { amount: fmt(line.claims) })
                                  : null,
                                line.recovery > 0n
                                  ? fill(t.company.wagesAdvanceCut, { amount: fmt(line.recovery) })
                                  : null,
                                line.carry > 0n
                                  ? fill(t.company.wagesAdvanceLeft, { amount: fmt(line.carry) })
                                  : null,
                                line.due > 0n
                                  ? fill(t.company.wagesDueTag, { amount: fmt(line.due) })
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </Text>
                          ) : null}
                          {line && sites.length > 0 ? (
                            <View
                              style={{
                                flexDirection: 'row',
                                flexWrap: 'wrap',
                                gap: theme.spacing.sm,
                              }}
                            >
                              {sites.map((site) => {
                                const picked = pickedFor(m.id);
                                const on = picked.includes(site.id);
                                return (
                                  <Chip
                                    key={site.id}
                                    label={site.name}
                                    selected={on}
                                    onCard
                                    repeatable
                                    onPress={() =>
                                      setSplit((cur) => ({
                                        ...cur,
                                        [m.id]: on
                                          ? picked.filter((id) => id !== site.id)
                                          : [...picked, site.id],
                                      }))
                                    }
                                  />
                                );
                              })}
                            </View>
                          ) : null}
                          <WageRowEditor
                            row={row}
                            patch={patch}
                            t={t.company}
                            dailyRateSet={rateOf(m.id) > 0n}
                            maxRecovery={
                              outstandingAdvance(view.entries, m.id, endOf(m.id)) > 0n
                                ? fmt(outstandingAdvance(view.entries, m.id, endOf(m.id)))
                                : null
                            }
                            dueOutstanding={dueOf(m.id)}
                            dueLabel={fill(t.company.wagesDueIn, { amount: fmt(dueOf(m.id)) })}
                            invalid={badIds.has(m.id) || (!!termMap.get(m.id) && !line)}
                            onSetDailyRate={() => {
                              setRateError(null);
                              setRateFor(m.id);
                            }}
                            onSavePay={(() => {
                              const save = payToSave(row, currency);
                              return save &&
                                (m.pay_type !== save.payType ||
                                  m.pay_amount_minor !== save.payAmountMinor)
                                ? () =>
                                    setRate.mutate({
                                      memberId: m.id,
                                      dailyRateMinor:
                                        m.daily_rate_minor == null
                                          ? null
                                          : String(m.daily_rate_minor),
                                      ...save,
                                    })
                                : null;
                            })()}
                          />
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </StandardCard>
              <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                {view.isAdmin ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t.company.wagesAddMember}
                    onPress={() => router.push(`/group/${groupId}/members` as never)}
                    style={{ ...cardStyle, justifyContent: 'center' }}
                  >
                    <Ionicons
                      name="person-add-outline"
                      size={iconSize.lg}
                      color={theme.color.brand}
                    />
                    <Text variant="caption" style={{ fontWeight: '700' }}>
                      {t.company.wagesAddMember}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </>
          )}
        </ScenicBody>
      </StatusScrollView>
      <EditTextSheet
        visible={rateFor !== null}
        title={t.company.wageRateTitle}
        hint={view.currency}
        value=""
        autoCapitalize="none"
        keyboardType="decimal-pad"
        saving={setRate.isPending}
        error={rateError}
        onClose={() => setRateFor(null)}
        onSave={(text) => {
          const minor = parseMinorInput(text, currency);
          const target = rateFor;
          if (!target) return;
          if (minor <= 0n) {
            setRateError(t.company.rateInvalid);
            return;
          }
          setRateError(null);
          setRate.mutate(
            {
              memberId: target,
              dailyRateMinor: minor.toString(),
              payType: 'daily',
              payAmountMinor: minor.toString(),
            },
            {
              onSuccess: () => setRateFor(null),
              onError: (caught) =>
                setRateError(friendlyError(caught, t.company.couldNotSave, 'company.wages')),
            },
          );
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          padding: theme.spacing.lg,
          paddingBottom: clearance,
          backgroundColor: theme.color.bg,
        }}
      >
        {done ? (
          <>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="caption" style={{ fontWeight: '700' }}>
                {t.company.wagesDone}
              </Text>
              <DoneMoment figure={fmt(paidTotal)} size={iconSize.lg} />
            </View>
            <Button label={t.common.done} onPress={() => router.back()} />
          </>
        ) : (
          <>
            <View>
              <Text variant="caption" style={{ fontWeight: '700' }}>
                {fill(t.company.wagesSelected, { n: String(chosen.length) })}
              </Text>
              <Text variant="micro" tone="muted">
                {t.company.wagesTotalPayout}
              </Text>
            </View>
            <ValueTick value={fmt(totals.net)} style={{ flex: 1, minWidth: 72 }}>
              <Text
                variant="heading"
                numberOfLines={1}
                style={{ fontSize: 18, fontWeight: '800', color: theme.color.brand }}
              >
                {fmt(totals.net)}
              </Text>
            </ValueTick>
            <Button
              label={progress ?? t.company.wagesPayAction}
              icon={
                <Ionicons
                  name="wallet-outline"
                  size={iconSize.lg}
                  color={theme.color.onButtonPrimary}
                />
              }
              disabled={chosen.length === 0 || paying || pay.isPending}
              onPress={() => void record()}
            />
          </>
        )}
      </View>
    </Screen>
  );
}

export default function CompanyWagesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <SuspendedGate groupId={id ?? ''}>
      <CompanyWagesScreenInner />
    </SuspendedGate>
  );
}
