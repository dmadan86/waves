/**
 * The owner's Home blocks, as drawn in the mockup: "needs your attention" and "coming up" (the stat
 * tiles and money actions now ride in the dashboard hero, `CompanyHero`). Each is its own Overview card (reorder or hide from Edit layout); all numbers come from
 * what the phone already holds. Waves records money; it never moves it.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { iconSize, useTheme } from '@waves/ui';

import { IconDisc, Skeleton } from '@/components/company/dashboard/overviewKit';
import { ListRow, SectionHeader, StandardCard } from '@/components/standard';
import { useUpcomingItems } from '@/data/companyCalendarItems';
import { useCompanyEntries } from '@/data/companyEntries';
import { useOverview } from '@/data/companyOverview';
import { usePendingVendorBills, useCompanyVendors } from '@/data/companyVendors';
import { useWorkdayAccess, useWorkTasks } from '@/data/companyWorkday';
import { todayIso } from '@/data/personal';
import { plural, useStrings, fill } from '@/i18n';
import { router } from '@/lib/navigation';
import { awaitingApprovals } from '@/lib/companyPending';
import { buildComingUp, buildNeedRows, taskFacts } from '@/lib/overviewHome';
import { clockText, compactMoney } from '@/lib/overviewMath';
import { companyInk } from '@/components/company/ink';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

/** Everything the blocks read, once per block: the viewer's tasks, claims awaiting them and what the company owes. */
export function useOverviewHome(groupId: string) {
  const view = useCompanyEntries(groupId);
  const access = useWorkdayAccess(groupId);
  const tasks = useWorkTasks(groupId);
  const vendors = useCompanyVendors(groupId);
  const bills = usePendingVendorBills(groupId);
  const o = useOverview(groupId, todayIso());
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  // Assignees, not people: managers can hold tasks too (owner sees employees + managers).
  const ids = new Set(access.assignees.map((m) => m.id));
  const facts = taskFacts(
    tasks.filter((x) => ids.has(x.memberId)),
    todayIso(),
    hhmm,
  );
  const claims = awaitingApprovals(view);
  const approvals = {
    count: claims.length + bills.count,
    total: [...claims.map((e) => e.amount), ...bills.bills.map((b) => b.amount)].reduce(
      (a, b) => a + b,
      0n,
    ),
  };
  let toVendors = 0n;
  for (const v of vendors.balances.values()) if (v > 0n) toVendors += v;
  return { view, o, facts, approvals, toVendors };
}

function useFmt(currency: string) {
  const { t, locale } = useStrings();
  return (minor: bigint) => compactMoney(minor, currency, locale, t.company.ovCrore);
}

/** `approvalsOnly`: just the claims-awaiting row (the task block above already shows tasks). */
export function NeedsAttention({
  groupId,
  approvalsOnly = false,
}: {
  groupId: string;
  approvalsOnly?: boolean;
}) {
  const theme = useTheme();
  const ci = companyInk(theme);
  const { t, locale } = useStrings();
  const { o, facts, approvals } = useOverviewHome(groupId);
  const fmt = useFmt(o.currency);
  if (!o.ready) return <Skeleton height={150} />;
  const rows = buildNeedRows(facts, approvals).filter(
    (r) => !approvalsOnly || r.kind === 'approve',
  );
  if (approvalsOnly && rows.length === 0) return null;
  const c = t.company;
  const go = (screen: string) => () => router.push(`/group/${groupId}/${screen}`);
  const line = (r: (typeof rows)[number]) => {
    if (r.kind === 'blocked')
      return {
        icon: 'warning-outline' as const,
        ink: ci.red,
        title: plural(locale, r.n, c.ovNeedBlockedN),
        detail: r.titles.slice(0, 2).join(', ') + (r.n > 2 ? '…' : ''),
        screen: 'company-work',
      };
    if (r.kind === 'approve')
      return {
        icon: 'cash-outline' as const,
        ink: ci.amber,
        title: plural(locale, r.n, c.ovNeedApproveN),
        detail: fill(c.ovNeedTotal, { amount: fmt(r.total) }),
        screen: 'company-pending',
      };
    return {
      icon: 'alarm-outline' as const,
      ink: ci.violet,
      title: plural(locale, r.n, c.ovNeedOverdueN),
      detail: r.first.dueTime
        ? fill(c.ovNeedDue, { title: r.first.title, time: clockText(r.first.dueTime, locale) })
        : r.first.title,
      screen: 'company-work',
    };
  };
  return (
    <StandardCard style={{ gap: theme.spacing.sm }}>
      <SectionHeader
        title={c.ovAttention}
        action={
          rows.length > 0
            ? { label: t.company.ovSeeAll, onPress: go('company-pending') }
            : undefined
        }
      />
      {rows.length === 0 ? (
        <ListRow
          leading={
            <IconDisc ink={ci.green} size={28}>
              <Ionicons name="checkmark" size={iconSize.sm} color={ci.green} />
            </IconDisc>
          }
          title={c.ovAllClear}
        />
      ) : (
        rows.map((r, i) => {
          const l = line(r);
          return (
            <ListRow
              key={r.kind}
              leading={
                <IconDisc ink={l.ink} size={28}>
                  <Ionicons name={l.icon} size={iconSize.sm} color={l.ink} />
                </IconDisc>
              }
              title={l.title}
              subtitle={l.detail}
              divider={i < rows.length - 1}
              onPress={go(l.screen)}
            />
          );
        })
      )}
    </StandardCard>
  );
}

export function ComingUpRow({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const ci = companyInk(theme);
  const { t, locale } = useStrings();
  const { facts, approvals, view } = useOverviewHome(groupId);
  const items = useUpcomingItems(groupId, 400);
  const today = todayIso();
  const ahead = items.filter((it) => it.day >= today);
  const pick = (kind: string) => ahead.find((it) => it.subKind === kind) ?? null;
  const next = ahead.find((it) => it.subKind === 'event' || it.subKind === 'holiday') ?? null;
  const cards = buildComingUp(
    view.isOwner ? pick('wage') : null,
    next,
    facts.dueThisWeek,
    approvals.count,
  );
  if (cards.length === 0) return null;
  const c = t.company;
  const when = (day: string, time: string | null) =>
    day === today
      ? [t.calendar.today, time ? clockText(time, locale) : null].filter(Boolean).join(', ')
      : dateTimeFormat(locale, {
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(`${day}T00:00:00Z`));
  return (
    <StandardCard style={{ gap: theme.spacing.sm }}>
      <SectionHeader
        title={c.ovComingUp}
        action={{
          label: t.company.ovSeeAll,
          onPress: () => router.push(`/group/${groupId}/company-calendar`),
        }}
      />
      <View>
        {cards.map((card, i) => {
          const spec =
            card.kind === 'payroll' || card.kind === 'event'
              ? {
                  icon: card.kind === 'payroll' ? 'cash-outline' : 'calendar-outline',
                  ink: ci.green,
                  title: card.kind === 'payroll' ? c.ovPayrollRun : card.title,
                  detail: when(card.day, card.time),
                  screen: 'company-calendar',
                }
              : card.kind === 'tasks'
                ? {
                    icon: 'calendar-outline',
                    ink: ci.violet,
                    title: plural(locale, card.n, c.ovCdTasksN),
                    detail: c.ovCdThisWeek,
                    screen: 'company-work',
                  }
                : {
                    icon: 'cash-outline',
                    ink: ci.red,
                    title: plural(locale, card.n, c.ovCdApprovalsN),
                    detail: c.ovCdWaiting,
                    screen: 'company-pending',
                  };
          return (
            <ListRow
              key={card.kind}
              leading={
                <Ionicons name={spec.icon as 'cash-outline'} size={iconSize.md} color={spec.ink} />
              }
              title={spec.title}
              amount={spec.detail}
              divider={i < cards.length - 1}
              onPress={() => router.push(`/group/${groupId}/${spec.screen}`)}
            />
          );
        })}
      </View>
    </StandardCard>
  );
}
