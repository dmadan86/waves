/**
 * The trip, day by day: what was planned, and what it actually cost.
 *
 * The reason this lives in Waves rather than in a notes app is the second half.
 * Anything can hold "Dudhsagar falls" under Saturday. Only the app that already
 * has the ledger can put ₹2,000 planned beside ₹3,150 spent, and say the trip
 * is ₹4,000 over on day four.
 *
 * Planned and spent sit next to each other and are never added together, and
 * neither is ever converted into the other's currency (ADR-003). A plan item is
 * not money: it moves nobody's balance, it never reaches the export, and
 * ticking it off is somebody saying they did the thing — not that they paid for
 * it.
 */

import { useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';

import {
  budgetProgress,
  budgetVariance,
  buildTimeline,
  dayNumber,
  forecast,
  spendByMember,
  subEventsForTemplate,
  type BudgetProgress,
  type PlanItem,
  spendBySubEvent,
  type SubEventExpense,
  type TimelineExpense,
  fallbackCurrency,
  deviceTimeZone,
} from '@waves/core';
import {
  AmountField,
  Button,
  Callout,
  Card,
  directionalIcon,
  EmptyState,
  iconSize,
  MoneyText,
  Row,
  Screen,
  Text,
  type Theme,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';

import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PlainHeader } from '@/components/standard';
import {
  useAddPlanItem,
  useCategoryBudgets,
  useClearMyTripBudget,
  useGroup,
  useGroupBudget,
  useMemberBudgets,
  usePlanItems,
  useRemovePlanItem,
  useSetGroupBudget,
  useSetMyTripBudget,
  useSetPlanItemDone,
} from '@/data/hooks';
import { withScenicGroup } from '@/components/ScenicScope';
import { displayName, isViewer } from '@/data/types';
import { friendlyError } from '@/lib/errors';
import { useViewerId } from '@/lib/auth';
import { SkeletonList } from '@/components/Skeletons';
import { CategoryBudgets } from '@/components/CategoryBudgets';
import { SubEventBudgets } from '@/components/SubEventBudgets';
import { UpcomingPayments } from '@/components/UpcomingPayments';
import { type VendorCandidate } from '@/lib/eventVendors';
import { vendorCandidates } from '@/lib/vendorCandidates';
import { showsUpcomingPayments, showsVendorTools } from '@/lib/eventOrganizer';
import { EventPlanHeader, EventPlanSummary, type PlanScope } from '@/components/EventPlanSummary';
import { fill, useStrings, type UiStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { useDialog } from '@/lib/dialog';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

/** Today where the trip is, not where the server is. */
function todayIn(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** 'Sat 14 Mar' from '2026-03-14', without letting a timezone move it. */
function dayLabel(day: string, locale: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const moment = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1));
  return dateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(moment);
}

function PlanScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const { confirm } = useDialog();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const [collapseRef, collapse] = useCollapsingTitle();

  // Identity for "which member am I", from the session rather than the profile:
  // the session is on the device at launch, the profile is a fetch that lands
  // later, and in the gap `profile?.id` is undefined — which `isViewer` refuses
  // to match, but only if it is given the right thing to compare. See
  // `lib/auth.useViewerId`.
  const viewerId = useViewerId();
  const { group, members, expenses } = useGroup(groupId);
  const plan = usePlanItems(groupId);
  const budgets = useMemberBudgets(groupId);
  const groupBudget = useGroupBudget(groupId);
  const categoryBudgets = useCategoryBudgets(groupId);

  // Every write goes through the offline queue (A23), so the plan works with no
  // connection and the mirror updates the moment a mutation is enqueued.
  const addItem = useAddPlanItem(groupId);
  const toggleItem = useSetPlanItemDone(groupId);
  const removeItem = useRemovePlanItem(groupId);
  const setMine = useSetMyTripBudget(groupId);
  const clearMineBudget = useClearMyTripBudget(groupId);
  const setOverall = useSetGroupBudget(groupId);

  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [itemAmount, setItemAmount] = useState<bigint>(0n);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currency = group.data?.default_currency ?? fallbackCurrency();
  const timeZone = group.data?.time_zone ?? deviceTimeZone();
  const today = todayIn(timeZone);

  const items: PlanItem[] = useMemo(
    () =>
      (plan.data ?? []).map((row) => ({
        id: row.id,
        day: row.day.slice(0, 10),
        startsAt: row.starts_at ? row.starts_at.slice(0, 5) : null,
        title: row.title,
        note: row.note,
        category: row.category,
        plannedMinor: row.planned_minor === null ? null : BigInt(row.planned_minor),
        currency: row.currency,
        done: row.done_at !== null,
        expenseId: row.expense_id,
        position: row.position,
      })),
    [plan.data],
  );

  const spend: TimelineExpense[] = useMemo(
    () =>
      expenses.rows
        .filter((expense) => expense.currentVersion && !expense.deleted_at)
        .map((expense) => ({
          id: expense.id,
          date: expense.currentVersion!.expense_date.slice(0, 10),
          description: expense.currentVersion!.description,
          category: expense.currentVersion!.category,
          amountMinor: BigInt(expense.currentVersion!.amount),
          currency: expense.currentVersion!.currency,
        })),
    [expenses.rows],
  );

  // Event organizer (docs/event-organizer.md): the sub-event tag and the
  // vendor-deposit fields, read off the same live expenses `spend` above
  // reads — two more views of one list, not a second fetch.
  const subEventSpend: SubEventExpense[] = useMemo(
    () =>
      expenses.rows
        .filter((expense) => expense.currentVersion && !expense.deleted_at)
        .map((expense) => ({
          subEventId: expense.currentVersion!.sub_event_id ?? null,
          currency: expense.currentVersion!.currency,
          amountMinor: BigInt(expense.currentVersion!.amount),
        })),
    [expenses.rows],
  );

  const timeline = useMemo(
    () =>
      buildTimeline({
        items,
        expenses: spend,
        startDate: group.data?.start_date?.slice(0, 10) ?? null,
        endDate: group.data?.end_date?.slice(0, 10) ?? null,
      }),
    [items, spend, group.data?.start_date, group.data?.end_date],
  );

  const variance = useMemo(() => budgetVariance(timeline), [timeline]);
  const currentDay = dayNumber(
    today,
    group.data?.start_date?.slice(0, 10) ?? null,
    group.data?.end_date?.slice(0, 10) ?? null,
  );

  // Per-member spend, from the shares the ledger already holds — the figure a
  // personal budget is a ceiling on. Built once; every member's bar reads it.
  const memberSpend = useMemo(
    () =>
      spendByMember(
        expenses.rows
          .filter((expense) => expense.currentVersion && !expense.deleted_at)
          .map((expense) => ({
            currency: expense.currentVersion!.currency,
            shares: Object.fromEntries(
              expense.currentVersion!.shares.map((s) => [s.member_id, BigInt(s.amount)]),
            ),
          })),
      ),
    [expenses.rows],
  );

  const myMember = (members.data ?? []).find((m) => isViewer(m, viewerId)) ?? null;
  const myMemberId = myMember?.id ?? null;
  const isAdmin = myMember?.role === 'admin';

  const overall = budgetProgress(
    groupBudget.data?.amountMinor != null
      ? {
          amountMinor: groupBudget.data.amountMinor,
          currency: groupBudget.data.currency ?? currency,
        }
      : null,
    timeline.spentByCurrency,
  );

  // What the caller is allowed to see: their own always, plus anybody who
  // shared. RLS already dropped everyone else's private row, so this is only a
  // display sort, never a privacy filter — the private ones are not here.
  const memberBudgets = (budgets.data ?? [])
    .map((row) => {
      const member = (members.data ?? []).find((m) => m.id === row.member_id) ?? null;
      const progress = budgetProgress(
        { amountMinor: BigInt(row.amount_minor), currency: row.currency },
        memberSpend.get(row.member_id),
      );
      return progress
        ? {
            memberId: row.member_id,
            name: member ? displayName(member, viewerId) : '—',
            visibility: row.visibility,
            isMine: row.member_id === myMemberId,
            progress,
          }
        : null;
    })
    .filter((b): b is NonNullable<typeof b> => b !== null)
    .sort((a, b) => (a.isMine === b.isMine ? 0 : a.isMine ? -1 : 1));

  const myBudget = memberBudgets.find((b) => b.isMine) ?? null;

  // Editors hold their amount in minor units — the unit the ledger speaks.
  const [editingMine, setEditingMine] = useState(false);
  const [myAmount, setMyAmount] = useState<bigint>(0n);
  const [myShare, setMyShare] = useState(false);
  const [editingOverall, setEditingOverall] = useState(false);
  const [overallAmount, setOverallAmount] = useState<bigint>(0n);

  const openMine = (): void => {
    setMyAmount(myBudget ? myBudget.progress.capMinor : 0n);
    setMyShare(myBudget ? myBudget.visibility === 'group' : false);
    setEditingMine(true);
  };

  const saveMine = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await setMine.mutateAsync({
        amountMinor: myAmount,
        currency,
        visibility: myShare ? 'group' : 'private',
      });
      setEditingMine(false);
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'plan.saveMine'));
    } finally {
      setBusy(false);
    }
  };

  const clearMine = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await clearMineBudget.mutateAsync();
      setEditingMine(false);
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'plan.clearMine'));
    } finally {
      setBusy(false);
    }
  };

  const openOverall = (): void => {
    setOverallAmount(overall ? overall.capMinor : 0n);
    setEditingOverall(true);
  };

  const saveOverall = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await setOverall.mutateAsync({ amountMinor: overallAmount, currency });
      setEditingOverall(false);
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'plan.saveOverall'));
    } finally {
      setBusy(false);
    }
  };

  const clearOverall = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await setOverall.mutateAsync({ amountMinor: null });
      setEditingOverall(false);
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'plan.clearOverall'));
    } finally {
      setBusy(false);
    }
  };

  const isTrip = group.data?.type === 'trip';
  // Event organizer (docs/event-organizer.md): the fixed sub-event list this
  // Event's template suggests — empty for a group with no template, which is
  // what hides the "Event budget" card below.
  const isEvent = showsVendorTools(group.data?.type);
  // Gated on the type too: a group re-typed away from Event keeps its template.
  const eventSubEvents = isEvent ? subEventsForTemplate(group.data?.event_template) : [];
  const subEventLabel = (id: string): string =>
    `${eventSubEvents.find((s) => s.id === id)?.emoji ?? ''} ${t.eventSubEvents[id] ?? id}`.trim();
  // Deposits still owing a balance, whatever the group is now: they are data
  // that must stay reachable even after a group is re-typed away from Event.
  const openDepositCount = useMemo(
    () =>
      expenses.rows.filter((expense) => {
        const v = expense.currentVersion;
        return (
          v && !expense.deleted_at && v.is_deposit === true && BigInt(v.balance_due_minor ?? 0) > 0n
        );
      }).length,
    [expenses.rows],
  );
  const showUpcoming = showsUpcomingPayments(group.data?.type, openDepositCount);
  const depositCandidates: VendorCandidate[] = useMemo(
    () =>
      showUpcoming
        ? vendorCandidates(expenses.rows, {
            subEvent: subEventLabel,
            category: (id) => (t.categories as Record<string, string | undefined>)[id] ?? null,
          })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showUpcoming, expenses.rows, t, eventSubEvents],
  );
  // Overall plan = the group's overall budget when set, else the sum of the
  // sub-event budgets (in the group's currency; currencies are never mixed).
  // Nothing set is 0, which the summary reads as "no budget", not "over".
  const eventScopes: PlanScope[] = useMemo(() => {
    const code = currency.toUpperCase();
    const bySub = spendBySubEvent(subEventSpend);
    const rows = (categoryBudgets.data ?? []).filter(
      (row) =>
        row.currency.toUpperCase() === code && eventSubEvents.some((s) => s.id === row.category),
    );
    const summed = rows.reduce((total, row) => total + row.amountMinor, 0n);
    const overallPlanned =
      groupBudget.data?.amountMinor != null &&
      (groupBudget.data.currency ?? currency).toUpperCase() === code
        ? groupBudget.data.amountMinor
        : summed;
    const usedIds = new Set([
      ...rows.map((row) => row.category),
      ...[...bySub].filter(([, spent]) => (spent[code] ?? 0n) > 0n).map(([id]) => id),
    ]);
    return [
      {
        id: null,
        label: t.eventOrganizer.planOverall,
        plannedMinor: overallPlanned,
        spentMinor: timeline.spentByCurrency[code] ?? 0n,
      },
      ...eventSubEvents
        .filter((s) => usedIds.has(s.id))
        .map((s) => ({
          id: s.id,
          label: subEventLabel(s.id),
          plannedMinor: rows.find((row) => row.category === s.id)?.amountMinor ?? 0n,
          spentMinor: bySub.get(s.id)?.[code] ?? 0n,
        })),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    categoryBudgets.data,
    groupBudget.data,
    subEventSpend,
    timeline,
    currency,
    eventSubEvents,
    t,
  ]);

  // Burn-rate: the pace so far, projected across the whole trip, per currency
  // and against the overall cap in its own currency (ADR-004). Empty until the
  // trip has both dates and a day of spend to read a pace from.
  const forecasts = useMemo(
    () =>
      isTrip
        ? forecast({
            spentByCurrency: timeline.spentByCurrency,
            budget:
              groupBudget.data?.amountMinor != null
                ? {
                    amountMinor: groupBudget.data.amountMinor,
                    currency: groupBudget.data.currency ?? currency,
                  }
                : null,
            today,
            startDate: group.data?.start_date?.slice(0, 10) ?? null,
            endDate: group.data?.end_date?.slice(0, 10) ?? null,
          })
        : [],
    [
      isTrip,
      timeline.spentByCurrency,
      groupBudget.data,
      today,
      group.data?.start_date,
      group.data?.end_date,
      currency,
    ],
  );

  // `busy` is async state, so a double-tap can fire two submits in the same tick
  // before it re-renders — each mints a fresh itemId, so both post. A synchronous
  // ref closes that window; the button still reflects `busy` for the UI.
  const submitting = useRef(false);
  const submit = async (day: string): Promise<void> => {
    if (!title.trim() || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await addItem.mutateAsync({
        day,
        title: title.trim(),
        currency,
        plannedMinor: itemAmount > 0n ? itemAmount : null,
      });
      setTitle('');
      setItemAmount(0n);
      setAddingTo(null);
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'plan.addItem'));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const toggle = async (item: PlanItem): Promise<void> => {
    setError(null);
    try {
      await toggleItem.mutateAsync({ itemId: item.id, done: !item.done });
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'plan.toggleItem'));
    }
  };

  const remove = async (item: PlanItem): Promise<void> => {
    const ok = await confirm({
      title: fill(t.itemize.removeItem, { label: item.title }),
      confirmLabel: t.common.remove,
      tone: 'danger',
    });
    if (!ok) return;
    setError(null);
    try {
      await removeItem.mutateAsync(item.id);
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'plan.removeItem'));
    }
  };

  if (group.isLoading || plan.isLoading) {
    // Shell first: the real header (back + title) paints instantly on
    // navigation; only the list below stands in as a skeleton while the mirror
    // read lands.
    return (
      <Screen edges={[]}>
        <PlainHeader title={t.plan} />
        <View style={{ paddingHorizontal: theme.spacing.xl }}>
          <SkeletonList rows={5} trailing={false} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={isEvent ? ['bottom'] : []}>
      {isEvent ? <EventPlanHeader /> : <PlainHeader title={t.plan} collapse={collapse} />}

      {/* The keyboard lifts the plan, as on Add vehicle, so the amount fields stay in view while
          typing. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          keyboardDismissMode="on-drag"
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.xl,
            paddingTop: isEvent ? theme.spacing.sm : theme.spacing.lg,
            paddingBottom: clearance,
            gap: isEvent ? theme.spacing.md : theme.spacing.xl,
          }}
          showsVerticalScrollIndicator={false}
        >
          {isEvent ? null : <LargeTitle collapse={collapse} title={t.plan} />}
          {error ? <Callout tone="negative">{error}</Callout> : null}

          {/* Planned against actual, per currency and never added together. An
            Event reads it from its budgets (no budget is "No budget set", never
            over budget); other groups from their plan items. */}
          {isEvent ? <EventPlanSummary currency={currency} scopes={eventScopes} /> : null}
          {!isEvent ? (
            <Card style={{ gap: theme.spacing.sm }}>
              <Text variant="caption" tone="muted">
                {currentDay
                  ? `${t.plan} · ${fill(t.dayNumber, { n: String(currentDay) })}`
                  : t.plan}
              </Text>
              {Object.keys(variance).length === 0 ? (
                <Text variant="caption" tone="faint">
                  {t.nothingPlannedYet}
                </Text>
              ) : (
                Object.entries(variance).map(([code, over]) => (
                  <Row key={code} style={{ justifyContent: 'space-between' }}>
                    <View>
                      <Text variant="caption" tone="muted">
                        {t.planned}
                      </Text>
                      <MoneyText
                        amount={timeline.plannedByCurrency[code] ?? 0n}
                        currency={code}
                        locale={locale}
                        variant="subheading"
                      />
                    </View>
                    <View>
                      <Text variant="caption" tone="muted">
                        {t.spent}
                      </Text>
                      <MoneyText
                        amount={timeline.spentByCurrency[code] ?? 0n}
                        currency={code}
                        locale={locale}
                        variant="subheading"
                      />
                    </View>
                    <View>
                      <Text variant="caption" tone="muted">
                        {over > 0n ? t.overBudget : t.underBudget}
                      </Text>
                      <MoneyText
                        amount={over < 0n ? -over : over}
                        currency={code}
                        locale={locale}
                        variant="subheading"
                        mode="plain"
                      />
                    </View>
                  </Row>
                ))
              )}
            </Card>
          ) : null}

          {/* Budgets: an overall ceiling the admin sets, and a personal one each
            member sets for themselves. A bar shows spend against each — and only
            the ones the reader is allowed to see are here, because the server
            never sent the private ones. */}
          {isTrip ? (
            <Card style={{ gap: theme.spacing.md }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Text variant="subheading">{t.budgets}</Text>
                {isAdmin && !editingOverall ? (
                  <Text variant="caption" tone="brand" onPress={openOverall}>
                    {overall ? t.overallBudget : `+ ${t.overallBudget}`}
                  </Text>
                ) : null}
              </Row>

              {editingOverall ? (
                <View style={{ gap: theme.spacing.sm }}>
                  <Text variant="caption" tone="muted">
                    {t.overallBudget}
                  </Text>
                  <AmountField
                    currency={currency}
                    value={overallAmount}
                    onChange={setOverallAmount}
                  />
                  <Row style={{ gap: theme.spacing.sm }}>
                    <Button
                      label={t.saveBudget}
                      size="sm"
                      disabled={busy}
                      onPress={() => void saveOverall()}
                    />
                    {overall ? (
                      <Button
                        label={t.clearBudget}
                        size="sm"
                        variant="ghost"
                        onPress={() => void clearOverall()}
                      />
                    ) : null}
                    <Button
                      label={t.cancel}
                      size="sm"
                      variant="ghost"
                      onPress={() => setEditingOverall(false)}
                    />
                  </Row>
                </View>
              ) : overall ? (
                <BudgetBar
                  label={t.overallBudget}
                  progress={overall}
                  locale={locale}
                  t={t}
                  theme={theme}
                />
              ) : null}

              {editingMine ? (
                <View style={{ gap: theme.spacing.sm }}>
                  <Text variant="caption" tone="muted">
                    {t.myBudget}
                  </Text>
                  <AmountField currency={currency} value={myAmount} onChange={setMyAmount} />
                  <Pressable
                    onPress={() => setMyShare((v) => !v)}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: myShare }}
                    accessibilityLabel={t.shareWithGroup}
                    hitSlop={8}
                  >
                    <Row style={{ gap: theme.spacing.sm, alignItems: 'center' }}>
                      <Ionicons
                        name={myShare ? 'checkbox' : 'square-outline'}
                        size={iconSize.lg}
                        color={myShare ? theme.color.brand : theme.color.textFaint}
                      />
                      <Text variant="caption">{myShare ? t.shareWithGroup : t.budgetPrivate}</Text>
                    </Row>
                  </Pressable>
                  <Row style={{ gap: theme.spacing.sm }}>
                    <Button
                      label={t.saveBudget}
                      size="sm"
                      disabled={busy}
                      onPress={() => void saveMine()}
                    />
                    {myBudget ? (
                      <Button
                        label={t.clearBudget}
                        size="sm"
                        variant="ghost"
                        onPress={() => void clearMine()}
                      />
                    ) : null}
                    <Button
                      label={t.cancel}
                      size="sm"
                      variant="ghost"
                      onPress={() => setEditingMine(false)}
                    />
                  </Row>
                </View>
              ) : (
                <Pressable
                  onPress={openMine}
                  accessibilityRole="button"
                  accessibilityLabel={t.myBudget}
                >
                  {myBudget ? (
                    <BudgetBar
                      label={t.myBudget}
                      progress={myBudget.progress}
                      locale={locale}
                      t={t}
                      theme={theme}
                      badge={myBudget.visibility === 'group' ? 'people' : 'lock-closed'}
                    />
                  ) : (
                    <Text variant="caption" tone="brand">
                      + {t.myBudget}
                    </Text>
                  )}
                </Pressable>
              )}

              {memberBudgets
                .filter((b) => !b.isMine)
                .map((b) => (
                  <BudgetBar
                    key={b.memberId}
                    label={b.name}
                    progress={b.progress}
                    locale={locale}
                    t={t}
                    theme={theme}
                  />
                ))}
            </Card>
          ) : null}

          {isTrip ? (
            <CategoryBudgets
              groupId={groupId}
              currency={currency}
              isAdmin={isAdmin}
              expenses={spend}
            />
          ) : null}

          {/* Event organizer (docs/event-organizer.md): one sub-event's planned
            budget against the ledger's own spend under that tag. Only on an
            Event group whose template suggests any sub-events — a plain
            Event with none picked gets no empty card. */}
          {eventSubEvents.length > 0 ? (
            <SubEventBudgets
              groupId={groupId}
              currency={currency}
              isAdmin={isAdmin}
              expenses={subEventSpend}
              subEvents={eventSubEvents}
            />
          ) : null}

          {/* Vendor deposits still owing a balance. Event groups always; any
            other group only while it still has an open deposit, so that money
            can be seen and settled. */}
          {showUpcoming ? (
            <UpcomingPayments
              groupId={groupId}
              candidates={depositCandidates}
              today={today}
              subEventLabel={subEventLabel}
              showEmpty
              onViewAll={() =>
                router.push({
                  pathname: `/group/${groupId}`,
                  params: { tab: 'vendors', vendorFilter: 'due' },
                })
              }
            />
          ) : null}

          {isTrip && forecasts.length > 0 ? (
            <Card style={{ gap: theme.spacing.sm }}>
              <Text variant="subheading">{t.tripInsights.forecast}</Text>
              {forecasts.map((f) => (
                <Row
                  key={f.currency}
                  style={{ justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <View>
                    <Text variant="caption" tone="muted">
                      {f.ended ? t.tripInsights.total : t.tripInsights.projectedTotal}
                    </Text>
                    <MoneyText
                      amount={f.projectedTotalMinor}
                      currency={f.currency}
                      locale={locale}
                      variant="subheading"
                      mode="plain"
                    />
                  </View>
                  {f.capMinor !== null ? (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text variant="caption" tone={f.onTrack ? 'muted' : 'negative'}>
                        {f.onTrack ? t.tripInsights.onTrack : t.overBudget}
                      </Text>
                      {!f.onTrack && f.projectedOverrunMinor !== null ? (
                        <MoneyText
                          amount={
                            f.projectedOverrunMinor < 0n
                              ? -f.projectedOverrunMinor
                              : f.projectedOverrunMinor
                          }
                          currency={f.currency}
                          locale={locale}
                          variant="caption"
                          mode="plain"
                        />
                      ) : null}
                    </View>
                  ) : null}
                </Row>
              ))}
            </Card>
          ) : null}

          {isTrip ? (
            <Pressable
              onPress={() => router.push(`/group/${groupId}/recap`)}
              accessibilityRole="button"
              accessibilityLabel={t.tripInsights.recap}
              style={{ paddingVertical: theme.spacing.xs }}
            >
              <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Text variant="caption" tone="brand">
                  {t.tripInsights.recap}
                </Text>
                <Ionicons
                  name={directionalIcon('chevron-forward')}
                  size={iconSize.sm}
                  color={theme.color.brand}
                />
              </Row>
            </Pressable>
          ) : null}

          {timeline.days.length === 0 ? (
            <EmptyState title={t.nothingPlannedYet} body={t.planEmptyBody} />
          ) : null}

          {timeline.days.map((day) => (
            <View key={day.day} style={{ gap: theme.spacing.sm }}>
              {/* The day heading is the day's add button.

                Every day used to carry a standing "+ Add" row beneath its
                items, which meant a screen of eight days wore eight identical
                buttons — the affordance repeated far more loudly than the plan
                it belonged to. The heading was already the thing being pointed
                at when somebody wanted to add to that day, so it does the job:
                tapping it opens the same inline field the row used to. */}
              <Pressable
                onPress={() => {
                  setAddingTo(day.day);
                  setTitle('');
                }}
                accessibilityRole="button"
                accessibilityLabel={`${t.add} — ${dayLabel(day.day, locale)}`}
                accessibilityHint={t.addPlanHint}
                // A heading is a line of text, and a line of text is a shorter
                // target than a finger. Now that this line is the only way to add
                // to a day it has to be reachable like a button: a full-height row
                // to aim at, and slop around it for the miss.
                hitSlop={8}
                style={({ pressed }) => ({
                  minHeight: 44,
                  justifyContent: 'center',
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text variant="subheading" tone={day.day === today ? 'brand' : 'default'}>
                    {dayLabel(day.day, locale)}
                  </Text>
                  {Object.entries(day.spentByCurrency).map(([code, amount]) => (
                    <MoneyText
                      key={code}
                      amount={amount}
                      currency={code}
                      locale={locale}
                      variant="caption"
                    />
                  ))}
                </Row>
              </Pressable>

              {/* A day with nothing planned, nothing spent and no open field has
                an empty card to show, and an empty card is a sliver of surface
                that reads as a rendering fault. It used to always hold at least
                the "+ Add" row; now that the heading carries that, the card
                only appears once there is something in it. */}
              {day.items.length > 0 || day.expenses.length > 0 || addingTo === day.day ? (
                <Card padded={false} style={{ paddingHorizontal: theme.spacing.lg }}>
                  {day.items.map((item) => (
                    <Row
                      key={item.id}
                      style={{ paddingVertical: theme.spacing.md, gap: theme.spacing.md }}
                    >
                      <Pressable
                        onPress={() => void toggle(item)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: item.done }}
                        accessibilityLabel={item.title}
                        hitSlop={10}
                      >
                        <Ionicons
                          name={item.done ? 'checkmark-circle' : 'ellipse-outline'}
                          size={iconSize.xl}
                          color={item.done ? theme.color.positive : theme.color.textFaint}
                        />
                      </Pressable>
                      <View style={{ flex: 1 }}>
                        <Text variant="body" tone={item.done ? 'faint' : 'default'}>
                          {item.startsAt ? `${item.startsAt}  ` : ''}
                          {item.title}
                        </Text>
                        {item.note ? (
                          <Text variant="micro" tone="muted">
                            {item.note}
                          </Text>
                        ) : null}
                      </View>
                      {item.plannedMinor !== null ? (
                        <MoneyText
                          amount={item.plannedMinor}
                          currency={item.currency}
                          locale={locale}
                          variant="caption"
                        />
                      ) : null}
                      <Pressable
                        onPress={() => void remove(item)}
                        accessibilityRole="button"
                        accessibilityLabel={fill(t.itemize.removeItem, { label: item.title })}
                        hitSlop={10}
                      >
                        <Ionicons name="close" size={iconSize.md} color={theme.color.textFaint} />
                      </Pressable>
                    </Row>
                  ))}

                  {/* What was actually spent that day, so the plan and the ledger
                  are read in one place rather than two screens apart. */}
                  {day.expenses.map((expense) => (
                    <Row
                      key={expense.id}
                      style={{ paddingVertical: theme.spacing.sm, gap: theme.spacing.md }}
                    >
                      <Ionicons
                        name="receipt-outline"
                        size={iconSize.md}
                        color={theme.color.textFaint}
                      />
                      <Text variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
                        {expense.description}
                      </Text>
                      <MoneyText
                        amount={expense.amountMinor}
                        currency={expense.currency}
                        locale={locale}
                        variant="caption"
                      />
                    </Row>
                  ))}

                  {/* Opened by the day's heading above. Nothing stands in its place
                  when closed: an empty day is already an invitation, and the
                  heading is the way in. */}
                  {addingTo === day.day ? (
                    <View style={{ paddingVertical: theme.spacing.md, gap: theme.spacing.sm }}>
                      <TextInput
                        value={title}
                        onChangeText={setTitle}
                        placeholder={t.whatIsPlanned}
                        accessibilityLabel={t.whatIsPlanned}
                        placeholderTextColor={theme.color.textFaint}
                        autoFocus
                        onSubmitEditing={() => void submit(day.day)}
                        style={{ fontSize: 16, color: theme.color.text, paddingVertical: 4 }}
                      />
                      <Text variant="caption" tone="muted">
                        {t.planned}
                      </Text>
                      <AmountField
                        currency={currency}
                        value={itemAmount}
                        onChange={setItemAmount}
                        size="compact"
                      />
                      <Row style={{ gap: theme.spacing.sm }}>
                        <Button
                          label={t.add}
                          size="sm"
                          disabled={busy}
                          onPress={() => void submit(day.day)}
                        />
                        <Button
                          label={t.cancel}
                          size="sm"
                          variant="ghost"
                          onPress={() => {
                            setAddingTo(null);
                            setTitle('');
                            setItemAmount(0n);
                          }}
                        />
                      </Row>
                    </View>
                  ) : null}
                </Card>
              ) : null}
            </View>
          ))}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

/**
 * One budget's bar: spent over cap, the fill green under and red over, and the
 * signed gap spelled out beneath so a full bar still says by how much. The
 * overflow rides the flag, never the bar — a bar cannot show 125%.
 */
function BudgetBar({
  label,
  progress,
  locale,
  t,
  theme,
  badge,
}: {
  label: string;
  progress: BudgetProgress;
  locale: string;
  t: UiStrings;
  theme: Theme;
  badge?: keyof typeof Ionicons.glyphMap;
}) {
  const fill = Math.max(0, Math.min(1, progress.ratio));
  const color = progress.over ? theme.color.negative : theme.color.positive;
  const gap = progress.remainingMinor < 0n ? -progress.remainingMinor : progress.remainingMinor;
  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Row style={{ gap: theme.spacing.xs, alignItems: 'center', flex: 1 }}>
          {badge ? (
            <Ionicons name={badge} size={iconSize.xs} color={theme.color.textFaint} />
          ) : null}
          <Text variant="caption" numberOfLines={1} style={{ flex: 1 }}>
            {label}
          </Text>
        </Row>
        <Row style={{ gap: theme.spacing.xs, alignItems: 'center' }}>
          <MoneyText
            amount={progress.spentMinor}
            currency={progress.currency}
            locale={locale}
            variant="caption"
            mode="plain"
          />
          <Text variant="caption" tone="faint">
            /
          </Text>
          <MoneyText
            amount={progress.capMinor}
            currency={progress.currency}
            locale={locale}
            variant="caption"
            mode="plain"
          />
        </Row>
      </Row>
      <View
        style={{
          height: 8,
          borderRadius: 4,
          backgroundColor: theme.color.border,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            width: `${fill * 100}%`,
            height: '100%',
            backgroundColor: color,
            borderRadius: 4,
          }}
        />
      </View>
      <Row style={{ gap: theme.spacing.xs, alignItems: 'center' }}>
        <MoneyText
          amount={gap}
          currency={progress.currency}
          locale={locale}
          variant="micro"
          mode="plain"
        />
        <Text variant="micro" tone={progress.over ? 'negative' : 'muted'}>
          {progress.over ? t.overBudget : t.budgetLeft}
        </Text>
      </Row>
    </View>
  );
}

export default withScenicGroup(PlanScreen);
