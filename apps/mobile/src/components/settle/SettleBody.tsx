/**
 * Settling up in a group, as plainly as it can be said: who owes me (remind
 * them), whom I owe (pay them), and nothing else until asked.
 *
 * One home: the top of a group's Balances tab. `useSettleFlow` holds the state
 * and writes; `SettlePayments`, `SettleHistory` and `SettleConfirm` draw them.
 *
 * Presentation only. The plan is the ledger's own (`useGroupLedger().transfers`,
 * simplified or pairwise as the group chose), reminders go through `useNudge`,
 * payments through the same hand-off + `useRecordSettlement` the screen has
 * always used (ADR-007: Waves records, it never moves money). Debts between
 * other members, the payment history and the who-pays-whom view sit below.
 */

import { PaymentWithdrawnError } from '@/lib/paymentWithdrawn';
import { randomUUID } from 'expo-crypto';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import {
  allocateSettlement,
  BalanceDirection,
  buildPaymentUri,
  format,
  money,
  railById,
  toMajorString,
  type CurrencyCode,
  type Receivable,
  fallbackCurrency,
} from '@waves/core';
import {
  Button,
  Callout,
  IconButton,
  directionalIcon,
  iconSize,
  MoneyText,
  Row,
  Text,
  useTheme,
} from '@waves/ui';

import { useBlockedUsers } from '@/data/blocked';
import {
  memberLookup,
  toLedgerSnapshots,
  useGroup,
  type GroupLedger,
  useConfirmSettlement,
  useRecordSettlement,
} from '@/data/hooks';
import {
  displayName,
  groupLabel,
  isBlockedMember,
  isGhost,
  payableAt,
  SettlementStatus,
  type MemberRow,
} from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { friendlyError } from '@/lib/errors';
import { useAuth } from '@/lib/auth';
import { useDialog } from '@/lib/dialog';
import { useGuestGuard } from '@/lib/guestGuard';
import { createSubmitGuard } from '@/lib/submitGuard';
import { router } from '@/lib/navigation';
import { groupDebtsByPerson, joinAmounts, type PersonAmount } from '@/lib/debtsByPerson';
import { isRatelessTransfer } from '@/lib/settleCurrency';
import { SettleConfirmSheet } from '@/components/settle/SettleConfirmSheet';
import { useAddRate } from '@/lib/useAddRate';
import { pendingPairKey, splitSettlePlan, type PlanTransfer } from '@/lib/settlePlan';
import { hasLeft, memberNameById } from '@/lib/memberName';
import { OwedStatus, claimsToConfirm, owedRowModel } from '@/lib/settleRow';
import { useToast } from '@/lib/toast';
import { popEntering } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';
import { ListPresence } from '@/components/standard';
import { useRemind } from '@/lib/useRemind';
import { defaultSettleMethod } from '@/lib/settleMethod';
import { filterOtherTransfers, sortPeopleDebts } from '@/lib/groupBalanceList';
import { PersonAvatar } from '@/components/PersonAvatar';
import { OverflowMenu } from '@/components/OverflowMenu';
import { type MenuAnchor } from '@/components/SortMenu';

/**
 * Everything the settle flow knows and does for one group; the sections below only draw it.
 *
 * `labelOf` dresses a name for the family lens — "Sharma family (Ravi)" for a
 * head settling for their family — and `partyOf` says which family a member
 * settles as, so a payment one family member has marked shows as pending on
 * the family's line for all of them. Both are left out in the person lens.
 */
export function useSettleFlow(
  groupId: string,
  ledger: GroupLedger,
  onRecorded: () => void,
  labelOf?: (memberId: string, name: string) => string,
  partyOf?: (memberId: string) => string,
) {
  const { t, locale } = useStrings();
  const { confirm, notify, choose } = useDialog();
  const { profile } = useAuth();
  const { blockedIds } = useBlockedUsers();

  const { group, members, everyone, expenses, settlements } = useGroup(groupId);
  const recordSettlement = useRecordSettlement(groupId);
  const confirmSettlement = useConfirmSettlement(groupId);
  const toast = useToast();
  const submitGuard = useRef(createSubmitGuard(randomUUID)).current;
  const guard = useGuestGuard();

  const [error, setError] = useState<string | null>(null);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterMember, setFilterMember] = useState<string | null>(null);
  // The row being confirmed stays put after the dialog closes, and only the
  // open flag flips, so the dialog keeps its words through its fade-out.
  const [settleAsk, setSettleAsk] = useState<{
    kind: 'received' | 'paid' | 'pay';
    transfer: PlanTransfer;
  } | null>(null);
  const [settleAskOpen, setSettleAskOpen] = useState(false);

  const currency = group.data?.default_currency ?? fallbackCurrency();
  const myMemberId = ledger.myMemberId;
  const lookup = useMemo(() => memberLookup(everyone.data), [everyone.data]);

  const split = useMemo(
    () => splitSettlePlan(ledger.transfers, myMemberId),
    [ledger.transfers, myMemberId],
  );

  const nameOf = (memberId: string, bare = false): string => {
    const name = memberNameById(lookup, memberId, {
      viewerId: null,
      blocked: blockedIds,
      someone: t.misc.someone,
      leftLabel: t.misc.memberLeft,
      bare,
    });
    return labelOf ? labelOf(memberId, name) : name;
  };
  const fmt = (value: bigint, code: string = currency): string =>
    format(money(value, code as CurrencyCode), { locale });

  const converts = ledger.convertsToGroupCurrency;
  /** A debt from a bill with no rate yet, in a group that settles in its own
   *  currency: not payable here (the server takes only the group currency), so
   *  the row offers to add the rate instead. */
  const rateless = (transfer: PlanTransfer): boolean =>
    isRatelessTransfer(transfer, currency, converts);
  const addRate = useAddRate(groupId);

  /**
   * What the payer still owes the payee, expense by expense — the payment is
   * applied against these oldest-first (ADR-007). Read off the bills as the
   * balances count them (a converted ₫ bill in the group's currency) and only in
   * the settlement's own currency, so an allocation never mixes units.
   */
  const receivablesFor = (fromId: string, toId: string, code: string): Receivable[] =>
    toLedgerSnapshots(expenses.rows, group.data)
      .filter((snapshot) => !snapshot.deletedAt && snapshot.currency === code)
      .map((snapshot) => {
        const owes = BigInt(snapshot.shares[fromId] ?? 0n);
        const paidByOther = BigInt(snapshot.payers[toId] ?? 0n);
        const portion = owes > 0n && paidByOther > 0n ? (owes * paidByOther) / snapshot.amount : 0n;
        return { expenseId: snapshot.id, date: snapshot.date, amount: portion };
      })
      .filter((receivable) => receivable.amount > 0n);

  /** Record one transfer of the plan as paid. The only write on this screen. */
  const record = async (transfer: PlanTransfer, rail: string): Promise<void> => {
    // A settlement is a write; an expired guest is read-only (ADR-006 addendum).
    if (guard.blockWrite()) return;
    if (transfer.amount <= 0n) return;
    // Never record a rate-less debt: the server refuses anything but the group
    // currency in a converting group. The rows never offer it; this is the floor.
    if (rateless(transfer)) return;
    setError(null);
    const receivables = receivablesFor(transfer.from, transfer.to, transfer.currency);
    const allocation =
      receivables.length > 0
        ? allocateSettlement({ amount: transfer.amount }, receivables)
        : { allocations: [], unallocated: transfer.amount };
    // One intent per transfer + rail: a second tap is ignored and a retry re-sends the same id.
    const intent = `${transfer.from}|${transfer.to}|${transfer.currency}|${transfer.amount}|${rail}`;
    await submitGuard
      .run(intent, async (id) => {
        try {
          await recordSettlement.mutateAsync({
            groupId,
            fromMemberId: transfer.from,
            toMemberId: transfer.to,
            amount: transfer.amount,
            rail,
            currency: transfer.currency,
            allocations: allocation.allocations,
            clientMutationId: id,
          });
          onRecorded();
        } catch (caught) {
          setError(friendlyError(caught, t.couldNotSave, 'settle.record'));
          throw caught;
        }
      })
      .catch(() => undefined);
  };

  /** Somebody paid me: ask before writing, it is easy to mis-tap a row. */
  const markReceived = (transfer: PlanTransfer): void => {
    setSettleAsk({ kind: 'received', transfer });
    setSettleAskOpen(true);
  };

  /** A payment already marked and waiting on the other side: say so, record nothing. */
  const explainPending = async (): Promise<void> => {
    await notify({ title: t.misc.settlePendingTitle, body: t.misc.settlePendingBody });
  };

  /** I already paid, outside the app. */
  const markPaid = (transfer: PlanTransfer): void => {
    setSettleAsk({ kind: 'paid', transfer });
    setSettleAskOpen(true);
  };

  /**
   * Pay: hand off to their payment app if their saved rail has one, otherwise
   * show the handle to copy; with no details at all it is simply "record it".
   * Either way Waves never moves the money (ADR-007); it records that somebody
   * says they did.
   */
  const pay = (transfer: PlanTransfer): void => {
    const payee = lookup.get(transfer.to);
    if (!payee || !payableAt(payee)) {
      markPaid(transfer);
      return;
    }
    // Ask how much first (it may be part of what is owed): the hand-off below
    // then opens their payment app with exactly that amount.
    setSettleAsk({ kind: 'pay', transfer });
    setSettleAskOpen(true);
  };

  const handOff = async (transfer: PlanTransfer): Promise<void> => {
    const payee = lookup.get(transfer.to);
    const payable = payee ? payableAt(payee) : null;
    if (!payee || !payable) return;
    const railInfo = railById(payable.rail);
    const uri = buildPaymentUri(
      {
        railId: payable.rail,
        handle: payable.handle,
        payeeName: displayName(payee),
        amount: transfer.amount,
        currency: transfer.currency,
        note: `Waves ${group.data?.name ?? ''}`.trim(),
      },
      (value, code) => toMajorString({ minor: value, currency: code }),
    );
    // A custom scheme with nothing installed fails silently, so ask first; an
    // https link always opens (worst case a web page).
    const canOpen = uri
      ? uri.kind === 'web' || (await Linking.canOpenURL(uri.uri).catch(() => false))
      : false;
    if (uri && canOpen) {
      await Linking.openURL(uri.uri);
      const paid = await confirm({
        title: t.extras.paymentWentThrough,
        body: t.extras.onlyIfCompleted,
        confirmLabel: t.misc.recordYes,
        cancelLabel: t.misc.recordNo,
      });
      if (paid) void record(transfer, payable.rail);
      return;
    }
    const recordIt = await confirm({
      title: t.misc.settlePayTitle.replace('{name}', displayName(payee)),
      body: t.misc.settlePayBody
        .replace('{rail}', railInfo?.label ?? t.misc.settleSendTo)
        .replace('{handle}', payable.handle),
      confirmLabel: t.misc.recordIt,
    });
    if (recordIt) void record(transfer, payable.rail);
  };

  const loading = group.isLoading || members.isLoading;

  const history = (settlements.data ?? [])
    .filter((row) => row.status !== SettlementStatus.Cancelled)
    .slice()
    .sort((a, b) => b.initiated_at.localeCompare(a.initiated_at));
  const shownHistory = showAllHistory ? history : history.slice(0, HISTORY_PREVIEW);
  const historyExpandable = history.length > HISTORY_PREVIEW;

  // A payment someone has marked but the other side has not confirmed yet.
  const pendingPairs = new Set(
    (settlements.data ?? [])
      .filter((row) => row.status === SettlementStatus.Initiated)
      .map((row) => pendingPairKey(row.from_member_id, row.to_member_id, row.currency, partyOf)),
  );
  const isPending = (transfer: PlanTransfer): boolean =>
    pendingPairs.has(pendingPairKey(transfer.from, transfer.to, transfer.currency, partyOf));

  // Members on either end of a payment between others: what the filter offers.
  const otherMembers = Array.from(
    new Set(split.others.flatMap((transfer) => [transfer.from, transfer.to])),
  );
  // A member who has dropped out of the list (their debts settled) cannot
  // stay selected, or the list would be empty with no way to see why.
  const activeFilter = filterMember && otherMembers.includes(filterMember) ? filterMember : null;
  const shownOthers = filterOtherTransfers(split.others, activeFilter);

  const personFor = (memberId: string): MemberRow | undefined => lookup.get(memberId);
  const ghostFor = (member: MemberRow | undefined): boolean =>
    Boolean(member && (isGhost(member) || isBlockedMember(member, blockedIds)));

  // The other side of the row being confirmed: who paid me, or whom I paid.
  const settleAskReceived = settleAsk?.kind === 'received';
  const settleAskOtherId = settleAsk
    ? settleAskReceived
      ? settleAsk.transfer.from
      : settleAsk.transfer.to
    : null;
  const settleAskName = settleAskOtherId ? nameOf(settleAskOtherId) : '';
  const settleAskMember = settleAskOtherId ? lookup.get(settleAskOtherId) : undefined;
  const settleAskTitle = (amount: bigint): string =>
    settleAsk?.kind === 'pay'
      ? t.misc.settlePayTitle.replace('{name}', settleAskName)
      : settleAsk
        ? fill(settleAskReceived ? t.misc.settleReceivedTitle : t.misc.settleConfirmPaidTitle, {
            amount: fmt(amount, settleAsk.transfer.currency),
            name: settleAskName,
          })
        : '';

  // One row per person, their currencies stacked (a person owing in two
  // currencies used to be two rows, and got two reminders). A debt with no rate
  // yet cannot be marked, paid or reminded about, so it keeps its own row.
  const owedPeople = groupDebtsByPerson(
    split.owesMe.filter((transfer) => !rateless(transfer)),
    'from',
    currency,
  );
  const owingPeople = groupDebtsByPerson(
    split.iOwe.filter((transfer) => !rateless(transfer)),
    'to',
    currency,
  );
  const ratelessOwed = split.owesMe.filter(rateless);
  const ratelessOwing = split.iOwe.filter(rateless);
  const groupName = groupLabel(group.data, members.data ?? [], profile?.id);
  const amountsText = (amounts: readonly PersonAmount[]): string =>
    joinAmounts(
      amounts.map((amount) => fmt(amount.minor, amount.currency)),
      t.ghostRemind.and,
      t.ghostRemind.comma,
    );

  /** With one currency the row acts on it; with several, the person picks which. */
  const pickAmount = async (
    amounts: readonly PersonAmount[],
    name: string,
  ): Promise<PlanTransfer | null> => {
    if (amounts.length <= 1) return amounts[0]?.transfer ?? null;
    const picked = await choose({
      title: t.settlePickAmount,
      body: name,
      options: amounts.map((amount, index) => ({
        id: String(index),
        label: fmt(amount.minor, amount.currency),
      })),
    });
    return picked === null ? null : (amounts[Number(picked)]?.transfer ?? null);
  };

  return {
    groupId,
    activeFilter,
    addRate,
    amountsText,
    claimsFrom: (fromId: string) => claimsToConfirm(settlements.data ?? [], myMemberId, fromId),
    confirmClaims: (ids: readonly string[]) =>
      ids.forEach((id) =>
        confirmSettlement.mutate(id, {
          onSuccess: () => toast.show(t.group.paymentConfirmedToast),
          onError: (error) => {
            if (error instanceof PaymentWithdrawnError)
              toast.show(fill(t.group.paymentWithdrawnToast, { name: error.payerName }), 'info');
          },
        }),
      ),
    currency,
    error,
    explainPending,
    filterOpen,
    ghostFor,
    group,
    groupName,
    handOff,
    history,
    historyExpandable,
    isPending,
    locale,
    markPaid,
    markReceived,
    nameOf,
    otherMembers,
    owedPeople,
    owingPeople,
    pay,
    personFor,
    pickAmount,
    ratelessOwed,
    ratelessOwing,
    record,
    recordSettlement,
    setFilterMember,
    setFilterOpen,
    setSettleAskOpen,
    setShowAllHistory,
    settleAsk,
    settleAskMember,
    settleAskName,
    settleAskOpen,
    settleAskReceived,
    settleAskTitle,
    showAllHistory,
    shownHistory,
    shownOthers,
    split,
    t,
    loading,
    // "Nothing to settle" and "nothing added yet" are different answers.
    hasActivity:
      expenses.rows.some((row) => !row.deleted_at) || (settlements.data ?? []).length > 0,
  };
}

export type SettleFlow = ReturnType<typeof useSettleFlow>;

/** The payments to make or receive, by who owes whom. The flow's only write is behind these rows. */
export function SettlePayments({ flow }: { flow: SettleFlow }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { t } = useStrings();
  const {
    groupId,
    group,
    groupName,
    activeFilter,
    addRate,
    amountsText,
    claimsFrom,
    confirmClaims,
    error,
    explainPending,
    filterOpen,
    ghostFor,
    isPending,
    locale,
    markPaid,
    markReceived,
    nameOf,
    otherMembers,
    owedPeople,
    hasActivity,
    owingPeople,
    pay,
    personFor,
    pickAmount,
    ratelessOwed,
    ratelessOwing,
    recordSettlement,
    setFilterMember,
    setFilterOpen,
    shownOthers,
    split,
  } = flow;
  const [sort, setSort] = useState<'amount' | 'amountLow' | 'name'>('amount');
  const [sortAnchor, setSortAnchor] = useState<MenuAnchor | null>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const pillRef = useRef<View>(null);
  const sortLabel = {
    amount: t.misc.sortAmountHigh,
    amountLow: t.misc.sortAmountLow,
    name: t.sort.name,
  };
  const openSort = () => {
    const pill = pillRef.current;
    if (!pill) return setSortOpen(true);
    pill.measureInWindow((x, y, width, height) => {
      setSortAnchor(width > 0 ? { x, y, width, height } : null);
      setSortOpen(true);
    });
  };
  const sortControls = (title: string, subtitle?: string) => (
    <>
      <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <CardHeader title={title} subtitle={subtitle} />
        </View>
        <View ref={pillRef} collapsable={false}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={fill(t.misc.sortPill, { label: sortLabel[sort] })}
            accessibilityState={{ expanded: sortOpen }}
            hitSlop={6}
            onPress={openSort}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.brandSoft,
            }}
          >
            <Ionicons name="swap-vertical" size={18} color={theme.color.brand} />
          </Pressable>
        </View>
      </Row>
      <OverflowMenu
        visible={sortOpen}
        onClose={() => setSortOpen(false)}
        anchor={sortAnchor}
        items={(['amount', 'amountLow', 'name'] as const).map((value) => ({
          icon: sort === value ? 'checkmark' : 'swap-vertical-outline',
          label: sortLabel[value],
          onPress: () => setSort(value),
        }))}
      />
    </>
  );
  const nothingToSettle =
    split.owesMe.length === 0 && split.iOwe.length === 0 && split.others.length === 0;
  return (
    // Rows already there on open stand still; rows that leave fade and the rest glide up.
    <LayoutAnimationConfig skipEntering>
      {nothingToSettle ? (
        <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
          {hasActivity ? (
            // Pops only when the last debt clears here, not when opening a settled group.
            <Animated.View entering={reduceMotion ? undefined : popEntering()}>
              <Ionicons name="checkmark-circle" size={iconSize.md} color={theme.color.positive} />
            </Animated.View>
          ) : null}
          <Text variant="body" tone="muted">
            {hasActivity ? t.allSettled : t.group.noBalancesYet}
          </Text>
        </Row>
      ) : null}
      {error ? <Callout tone="negative">{error}</Callout> : null}

      {split.owesMe.length > 0 ? (
        <ListPresence>
          <Card>
            {sortControls(t.group.paymentsToSettle)}
            {sortPeopleDebts(owedPeople, sort, nameOf, locale).map((debts) => {
              const person = personFor(debts.memberId);
              // Who left says so on the status line, not as a "(left)" on the name.
              const name = nameOf(debts.memberId, true);
              return (
                <ListPresence key={debts.memberId}>
                  <OwedPersonRow
                    groupId={groupId}
                    groupName={groupName}
                    joinToken={group.data?.join_token ?? null}
                    memberId={debts.memberId}
                    member={person}
                    name={name}
                    ghost={ghostFor(person)}
                    amounts={debts.amounts}
                    pending={debts.amounts.some((amount) => isPending(amount.transfer))}
                    toConfirm={claimsFrom(debts.memberId)}
                    onConfirm={confirmClaims}
                    locale={locale}
                    disabled={recordSettlement.isPending}
                    // The row has always been the way to say "they paid me".
                    onPress={() =>
                      void pickAmount(debts.amounts, name).then((transfer) => {
                        if (!transfer) return;
                        return isPending(transfer) ? explainPending() : markReceived(transfer);
                      })
                    }
                  />
                </ListPresence>
              );
            })}
            {ratelessOwed.map((transfer) => {
              const person = personFor(transfer.from);
              return (
                <ListPresence key={`${transfer.from}-${transfer.currency}`}>
                  <RatelessTile
                    name={nameOf(transfer.from)}
                    member={person}
                    ghost={ghostFor(person)}
                    amount={transfer.amount}
                    currency={transfer.currency}
                    direction={BalanceDirection.OwedToYou}
                    locale={locale}
                    onAddRate={() =>
                      void addRate({
                        currency: transfer.currency,
                        parties: [transfer.from, transfer.to],
                      })
                    }
                  />
                </ListPresence>
              );
            })}
          </Card>
        </ListPresence>
      ) : null}

      {split.iOwe.length > 0 ? (
        <ListPresence>
          <Card>
            {sortControls(t.misc.paymentsToMake, t.misc.settleYouOweTitle)}
            {sortPeopleDebts(owingPeople, sort, nameOf, locale).map((debts) => {
              const person = personFor(debts.memberId);
              const name = nameOf(debts.memberId);
              const amountText = amountsText(debts.amounts);
              const pending = debts.amounts.some((amount) => isPending(amount.transfer));
              return (
                <ListPresence key={debts.memberId}>
                  <PersonTile
                    name={name}
                    member={person}
                    ghost={ghostFor(person)}
                    status={
                      !person || isGhost(person)
                        ? t.notJoinedYet
                        : pending
                          ? t.misc.settleStatusPending
                          : null
                    }
                    hint={t.misc.settleTapPaid}
                    amounts={debts.amounts}
                    direction={BalanceDirection.YouOwe}
                    locale={locale}
                    // Already paid outside the app: the row records it, the
                    // button hands off to their payment app.
                    accessibilityLabel={fill(t.misc.settleMarkPaidA11y, {
                      name,
                      amount: amountText,
                    })}
                    onPress={() =>
                      void pickAmount(debts.amounts, name).then((transfer) => {
                        if (!transfer) return;
                        return isPending(transfer) ? explainPending() : markPaid(transfer);
                      })
                    }
                    disabled={recordSettlement.isPending}
                    action={
                      <PayPill
                        label={t.misc.settlePay}
                        accessibilityLabel={fill(t.misc.settlePayA11y, {
                          name,
                          amount: amountText,
                        })}
                        disabled={recordSettlement.isPending}
                        onPress={() =>
                          void pickAmount(debts.amounts, name).then((transfer) =>
                            transfer ? pay(transfer) : undefined,
                          )
                        }
                      />
                    }
                  />
                </ListPresence>
              );
            })}
            {ratelessOwing.map((transfer) => {
              const person = personFor(transfer.to);
              return (
                <ListPresence key={`${transfer.to}-${transfer.currency}`}>
                  <RatelessTile
                    name={nameOf(transfer.to)}
                    member={person}
                    ghost={ghostFor(person)}
                    amount={transfer.amount}
                    currency={transfer.currency}
                    direction={BalanceDirection.YouOwe}
                    locale={locale}
                    onAddRate={() =>
                      void addRate({
                        currency: transfer.currency,
                        parties: [transfer.from, transfer.to],
                      })
                    }
                  />
                </ListPresence>
              );
            })}
          </Card>
        </ListPresence>
      ) : null}

      {recordSettlement.isPending ? <ActivityIndicator color={theme.color.brand} /> : null}

      {split.others.length > 0 ? (
        <ListPresence>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.sm }}>
              <View style={{ flex: 1 }}>
                <CardHeader
                  title={t.misc.settleBetweenOthers}
                  subtitle={t.misc.settleBetweenOthersSub}
                />
              </View>
              <FilterPill
                label={activeFilter ? nameOf(activeFilter) : t.misc.settleFilterAll}
                onPress={() => setFilterOpen((open) => !open)}
                open={filterOpen}
              />
            </View>
            {filterOpen ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
                {[null, ...otherMembers].map((id) => (
                  <FilterChip
                    key={id ?? 'all'}
                    label={id ? nameOf(id) : t.misc.settleFilterAll}
                    selected={id === activeFilter}
                    onPress={() => {
                      setFilterMember(id);
                      setFilterOpen(false);
                    }}
                  />
                ))}
              </View>
            ) : null}
            {shownOthers.map((transfer) => (
              <ListPresence
                key={`${transfer.from}-${transfer.to}-${transfer.currency}-${transfer.amount}`}
              >
                <OtherTile
                  onPress={() => router.push(`/group/${groupId}/simplify`)}
                  fromName={nameOf(transfer.from)}
                  toName={nameOf(transfer.to)}
                  from={personFor(transfer.from)}
                  to={personFor(transfer.to)}
                  fromGhost={ghostFor(personFor(transfer.from))}
                  toGhost={ghostFor(personFor(transfer.to))}
                  amount={transfer.amount}
                  currency={transfer.currency}
                  locale={locale}
                />
              </ListPresence>
            ))}
          </Card>
        </ListPresence>
      ) : null}
    </LayoutAnimationConfig>
  );
}

/** Past payments. (Who pays whom is the button beside Group totals.) */
export function SettleHistory({ flow }: { flow: SettleFlow }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const {
    ghostFor,
    history,
    historyExpandable,
    nameOf,
    personFor,
    setShowAllHistory,
    showAllHistory,
    shownHistory,
  } = flow;
  const [historyOpen, setHistoryOpen] = useState(false);
  const hasHistory = history.length > 0;
  const tile = (props: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    subtitle: string;
    onPress?: () => void;
    role: 'link' | 'button';
    expanded?: boolean;
  }) => (
    <Pressable
      accessibilityRole={props.role}
      accessibilityLabel={`${props.title}. ${props.subtitle}`}
      accessibilityState={props.expanded === undefined ? undefined : { expanded: props.expanded }}
      disabled={!props.onPress}
      onPress={props.onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        padding: theme.spacing.sm,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.color.surface,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Ionicons name={props.icon} size={iconSize.base} color={theme.color.brand} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="subheading" numberOfLines={1}>
          {props.title}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {props.subtitle}
        </Text>
      </View>
      {props.onPress ? (
        <Ionicons
          name={directionalIcon('chevron-forward')}
          size={iconSize.md}
          color={theme.color.textMuted}
        />
      ) : null}
    </Pressable>
  );
  return (
    <>
      <Row style={{ gap: theme.spacing.sm }}>
        {tile({
          icon: 'time-outline',
          title: t.misc.settleHistory,
          subtitle: hasHistory
            ? plural(locale, history.length, t.misc.settlePaymentsCount)
            : t.misc.settleNoHistory,
          role: 'button',
          // Nothing to open while there are no payments.
          onPress: hasHistory ? () => setHistoryOpen((open) => !open) : undefined,
          expanded: historyOpen,
        })}
      </Row>
      {historyOpen && hasHistory ? (
        <Card>
          {shownHistory.map((row) => (
            <OtherTile
              key={row.id}
              fromName={nameOf(row.from_member_id)}
              toName={nameOf(row.to_member_id)}
              from={personFor(row.from_member_id)}
              to={personFor(row.to_member_id)}
              fromGhost={ghostFor(personFor(row.from_member_id))}
              toGhost={ghostFor(personFor(row.to_member_id))}
              amount={BigInt(row.amount)}
              currency={row.currency}
              locale={locale}
              date={row.initiated_at}
              past
            />
          ))}
          {historyExpandable ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: showAllHistory }}
              hitSlop={{ top: 8, bottom: 8 }}
              onPress={() => setShowAllHistory((open) => !open)}
              style={{ alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center' }}
            >
              <Text variant="caption" tone="brand">
                {showAllHistory ? t.misc.settleHideAll : t.misc.settleSeeAll}
              </Text>
              <Ionicons
                name={showAllHistory ? 'chevron-up' : directionalIcon('chevron-forward')}
                size={iconSize.sm}
                color={theme.color.brand}
              />
            </Pressable>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}

/** The confirm sheet for the row being recorded. Rendered once, outside any list. */
export function SettleConfirm({ flow }: { flow: SettleFlow }) {
  const { t } = useStrings();
  const {
    handOff,
    record,
    setSettleAskOpen,
    settleAsk,
    settleAskMember,
    settleAskName,
    settleAskOpen,
    settleAskReceived,
    settleAskTitle,
  } = flow;
  return (
    <>
      {settleAsk ? (
        <SettleConfirmSheet
          visible={settleAskOpen}
          onClose={() => setSettleAskOpen(false)}
          defaultMethod={defaultSettleMethod({
            handoff: false,
            payeeHasUpi: settleAskMember ? payableAt(settleAskMember)?.rail === 'upi' : false,
          })}
          editable
          hideMethods={settleAsk.kind === 'pay'}
          onConfirm={(method, amount) => {
            setSettleAskOpen(false);
            // A part payment is the same settlement, just for less.
            const part = { ...settleAsk.transfer, amount };
            if (settleAsk.kind === 'pay') void handOff(part);
            else void record(part, method);
          }}
          title={settleAskTitle}
          body={
            settleAsk.kind === 'pay'
              ? ''
              : settleAskReceived
                ? t.misc.settleConfirmReceivedBody
                : t.misc.settleConfirmPaidBody
          }
          avatar={
            <MemberAvatar
              name={settleAskName}
              member={settleAskMember}
              ghost={settleAskMember ? isGhost(settleAskMember) : false}
              size={40}
            />
          }
          name={settleAskName}
          relation={settleAskReceived ? t.misc.settleConfirmPaidYou : t.misc.settleConfirmYouPaid}
          amount={settleAsk.transfer.amount}
          currency={settleAsk.transfer.currency as CurrencyCode}
          confirmLabel={
            settleAskReceived
              ? t.misc.settleReceivedConfirm
              : settleAsk.kind === 'pay'
                ? t.misc.settlePay
                : t.misc.settleConfirmPaidYes
          }
        />
      ) : null}
    </>
  );
}

const HISTORY_PREVIEW = 3;

/** A section of compact settlement rows. */
function Card({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        gap: theme.spacing.xs,
        backgroundColor: theme.color.surface,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.md,
      }}
    >
      {children}
    </View>
  );
}

/** The card's title; the optional subtitle is only for copy that changes what a row means. */
function CardHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? (
        <Text variant="caption" tone="muted">
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A compact Pay pill. The shared Button's smallest size is 38pt, which made
 * the row taller than its avatar; this keeps the same primary look
 * (`buttonPrimary`, as the confirm sheet's button uses) at 32pt.
 */
function PayPill({
  label,
  accessibilityLabel,
  disabled,
  onPress,
  tinted = false,
}: {
  label: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
  /** The soft Record look; the solid default is for Pay. */
  tinted?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 32,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tinted
          ? theme.color.brandSoft
          : pressed
            ? theme.color.buttonPrimaryPressed
            : theme.color.buttonPrimary,
        opacity: disabled ? 0.5 : pressed && tinted ? 0.7 : 1,
      })}
    >
      <Text
        variant="caption"
        tone={tinted ? 'brand' : 'onBrand'}
        numberOfLines={1}
        style={{ fontWeight: '700' }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Standard rows, separated by a subtle rule. */
function Tile({ children, dense = false }: { children: ReactNode; dense?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        borderBottomWidth: 1,
        borderBottomColor: theme.color.border,
        paddingVertical: theme.spacing.sm,
        minHeight: dense ? 56 : 64,
        justifyContent: 'center',
      }}
    >
      {children}
    </View>
  );
}

/** An avatar that resolves the member's photo itself (a hook cannot run in a map). */
function MemberAvatar({
  name,
  member,
  ghost,
  size,
}: {
  name: string;
  member?: MemberRow;
  ghost: boolean;
  size: number;
}) {
  return <PersonAvatar name={name} ghost={ghost} member={member} size={size} />;
}

/**
 * The compact "All ⌄" pill. The filter is by member: every payment that
 * member is on either end of.
 */
function FilterPill({
  label,
  open,
  onPress,
}: {
  label: string;
  open: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open }}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        maxWidth: 190,
        height: 34,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.color.brandSoft,
      }}
    >
      <Text variant="caption" tone="brand" numberOfLines={1} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <Ionicons
        name={open ? 'chevron-up' : 'chevron-down'}
        size={iconSize.sm}
        color={theme.color.brand}
      />
    </Pressable>
  );
}

function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        paddingHorizontal: theme.spacing.md,
        height: 32,
        justifyContent: 'center',
        borderRadius: theme.radius.pill,
        backgroundColor: selected ? theme.color.brand : theme.color.surfaceMuted,
      }}
    >
      <Text variant="caption" tone={selected ? 'onBrand' : 'default'} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The row action and reminder stay separate for screen readers. */
function PersonTile({
  name,
  member,
  ghost,
  status,
  hint,
  amounts,
  direction,
  locale,
  action,
  onPress,
  disabled,
  accessibilityLabel,
}: {
  name: string;
  member?: MemberRow;
  ghost: boolean;
  status: string | null;
  /** Shown in the status line when there is no status: what a tap does. */
  hint: string;
  amounts: readonly PersonAmount[];
  direction: BalanceDirection;
  locale: string;
  action?: ReactNode;
  onPress: () => void;
  disabled: boolean;
  accessibilityLabel: string;
}) {
  const theme = useTheme();
  // The tappable part and the action are siblings: nesting a button inside a
  // button hides the inner one from a screen reader.
  const dim = ({ pressed }: { pressed: boolean }) => ({ opacity: pressed ? 0.7 : 1 });
  return (
    <Tile>
      <Row style={{ gap: theme.spacing.md, alignItems: 'flex-start' }}>
        <MemberAvatar name={name} member={member} ghost={ghost} size={40} />
        <View style={{ flex: 1, minWidth: 0, gap: theme.spacing.xs }}>
          <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={accessibilityLabel}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={onPress}
              style={(state) => [
                {
                  flex: 1,
                  minWidth: 0,
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  gap: theme.spacing.sm,
                },
                dim(state),
              ]}
            >
              <Text variant="subheading" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
                {name}
              </Text>
            </Pressable>
            <Pressable
              accessible={false}
              disabled={disabled}
              onPress={onPress}
              style={(state) => [{ alignItems: 'flex-end', minWidth: 0 }, dim(state)]}
            >
              {amounts.map((amount) => (
                <MoneyText
                  exact
                  key={amount.currency}
                  amount={amount.minor}
                  currency={amount.currency as CurrencyCode}
                  locale={locale}
                  mode="plain"
                  tone={direction === BalanceDirection.OwedToYou ? 'brand' : 'negative'}
                  style={{ flexShrink: 1 }}
                />
              ))}
            </Pressable>
          </Row>
          <Row style={{ gap: theme.spacing.sm, alignItems: 'center' }}>
            <Pressable
              accessible={false}
              disabled={disabled}
              onPress={onPress}
              style={(state) => [{ flex: 1, minWidth: 0 }, dim(state)]}
            >
              <Text variant="caption" tone="muted" numberOfLines={2}>
                {status ?? hint}
              </Text>
            </Pressable>
          </Row>
        </View>
      </Row>
      {action ? (
        <Row
          style={{
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: theme.spacing.xs,
            marginTop: theme.spacing.xs,
          }}
        >
          {action}
        </Row>
      ) : null}
    </Tile>
  );
}

/**
 * Someone who owes me, and the one reminder they get however many currencies
 * they owe in.
 *
 * One reminder for everybody; it opens the channel sheet (`useRemind`):
 * Waves push for members on Waves, WhatsApp, SMS or Share otherwise. The push is
 * sent once: `waves_nudge_to_settle` takes a currency and its one-a-day limit is
 * per pair, not per currency, so it goes about the first amount (the group's
 * currency when they owe in it) and opens the group, where every amount is. The
 * off-app message names every amount and carries the group's join link.
 */
function OwedPersonRow({
  groupId,
  groupName,
  joinToken,
  memberId,
  member,
  name,
  ghost,
  amounts,
  pending,
  toConfirm,
  onConfirm,
  locale,
  disabled,
  onPress,
}: {
  groupId: string;
  groupName: string;
  joinToken: string | null;
  memberId: string;
  member?: MemberRow;
  name: string;
  ghost: boolean;
  amounts: readonly PersonAmount[];
  pending: boolean;
  /** Their payments to me still waiting for my yes. */
  toConfirm: readonly string[];
  onConfirm: (settlementIds: readonly string[]) => void;
  locale: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const joined = Boolean(member && !isGhost(member));
  const left = hasLeft(member);
  const amountText = joinAmounts(
    amounts.map((amount) =>
      format(money(amount.minor, amount.currency as CurrencyCode), { locale }),
    ),
    t.ghostRemind.and,
    t.ghostRemind.comma,
  );

  const lead = amounts[0];
  const remind = useRemind({
    groupId,
    memberId,
    currency: lead?.currency ?? '',
    joined,
    phone: member?.invite_phone ?? null,
    joinToken,
    name,
    groupName,
    amountText,
  });

  const row = owedRowModel({
    joined,
    hasMember: Boolean(member),
    left,
    pending,
    reminded: remind.reminded,
  });
  const status =
    row.status === OwedStatus.Feedback
      ? (remind.outcome?.label ?? t.people.reminded)
      : row.status === OwedStatus.Pending
        ? t.misc.settleStatusPending
        : row.status === OwedStatus.Left
          ? t.misc.settleLeftOwes
          : row.status === OwedStatus.NotOnWaves
            ? t.notJoinedYet
            : null;

  // Record is the one primary button: they paid me, outside the app. Remind is a
  // small bell beside it, so every debt owed to you can be reminded here whatever
  // the member's net balance or currency.
  const action = (
    <>
      {row.remind ? (
        <IconButton
          label={fill(t.misc.settleRemindA11y, { name, amount: amountText })}
          onPress={remind.open}
        >
          <Ionicons name="notifications-outline" size={iconSize.md} color={theme.color.brand} />
        </IconButton>
      ) : null}
      {toConfirm.length > 0 ? (
        // They say they paid: the yes is right here, not on another screen.
        <PayPill
          label={t.group.confirmReceived}
          accessibilityLabel={`${t.group.confirmReceived}: ${name}, ${amountText}`}
          disabled={disabled}
          onPress={() => onConfirm(toConfirm)}
        />
      ) : (
        <PayPill
          label={t.misc.settleRecord}
          tinted
          accessibilityLabel={fill(t.misc.settleRecordA11y, { name, amount: amountText })}
          disabled={disabled}
          onPress={onPress}
        />
      )}
      {remind.sheet}
    </>
  );

  return (
    <PersonTile
      name={name}
      member={member}
      ghost={ghost}
      status={status}
      hint={t.misc.settleTapReceived}
      amounts={amounts}
      direction={BalanceDirection.OwedToYou}
      locale={locale}
      accessibilityLabel={`${name}, ${amountText}. ${left ? `${t.misc.settleLeftOwes}. ` : ''}${t.misc.settleReceivedHint}`}
      onPress={onPress}
      disabled={disabled}
      action={action}
    />
  );
}

/**
 * A debt from a bill that has no rate yet, in a group that settles in its own
 * currency. It still shows (the debt is real, in the bill's own currency), but
 * it cannot be paid, marked or reminded about until the bill has a rate — then
 * it joins the group-currency total above. The one action is to add that rate.
 */
function RatelessTile({
  name,
  member,
  ghost,
  amount,
  currency,
  direction,
  locale,
  onAddRate,
}: {
  name: string;
  member?: MemberRow;
  ghost: boolean;
  amount: bigint;
  currency: string;
  direction: BalanceDirection;
  locale: string;
  onAddRate: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <Tile>
      <Row style={{ gap: theme.spacing.md, alignItems: 'center' }}>
        <View
          accessible
          accessibilityLabel={`${name}. ${t.fx.noRateYet}`}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}
        >
          <MemberAvatar name={name} member={member} ghost={ghost} size={40} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="subheading" numberOfLines={1}>
              {name}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {t.fx.noRateYet}
            </Text>
          </View>
          <MoneyText
            exact
            amount={amount}
            currency={currency as CurrencyCode}
            locale={locale}
            mode="balance"
            direction={direction}
          />
        </View>
        <Button
          label={t.fx.addRateAction}
          size="sm"
          variant="secondary"
          accessibilityLabel={`${name}. ${t.fx.noRateYet}. ${t.fx.addRateAction}`}
          onPress={onAddRate}
        />
      </Row>
    </Tile>
  );
}

/**
 * A payment between two members: who, an arrow, whom, and the amount with its
 * date beneath when the payment has one (a recorded payment does; a planned
 * transfer is computed and has none).
 */
function OtherTile({
  onPress,
  fromName,
  toName,
  from,
  to,
  fromGhost,
  toGhost,
  amount,
  currency,
  locale,
  date,
  past = false,
}: {
  fromName: string;
  toName: string;
  from?: MemberRow;
  to?: MemberRow;
  onPress?: () => void;
  fromGhost: boolean;
  toGhost: boolean;
  amount: bigint;
  currency: string;
  locale: string;
  date?: string;
  /** A recorded payment (history) reads in the past tense: "paid", not "pays". */
  past?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const dateText = date
    ? dateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(
        new Date(date),
      )
    : null;
  const who = fill(past ? t.misc.settleHistoryPaid : t.simplifyPaysWhom, {
    from: fromName,
    to: toName,
  });
  const amountText = format(money(amount, currency as CurrencyCode), { locale });
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessible={Boolean(onPress)}
      accessibilityLabel={onPress ? `${who}. ${amountText}` : undefined}
      onPress={onPress}
      disabled={!onPress}
    >
      <Tile dense>
        <Row
          accessible={!onPress}
          accessibilityLabel={`${who}. ${amountText}${dateText ? `. ${dateText}` : ''}`}
          style={{ gap: theme.spacing.md, alignItems: 'center' }}
        >
          {/* The pair, overlapped, and the names stacked beside them: the payer
            on the first line, "→ receiver" on the second. Two names side by
            side squeezed each into a third of the row, and a long one
            ("Rvs R Deepak") was cut to nothing; stacked, each gets the full
            width of the text column. */}
          <View style={{ flexDirection: 'row' }}>
            <MemberAvatar name={fromName} member={from} ghost={fromGhost} size={30} />
            <View
              style={{
                marginStart: -8,
                borderRadius: 17,
                borderWidth: 2,
                borderColor: theme.color.surfaceMuted,
              }}
            >
              <MemberAvatar name={toName} member={to} ghost={toGhost} size={30} />
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="body" numberOfLines={1} style={{ fontWeight: '600' }}>
              {fromName}
            </Text>
            <Row style={{ gap: 4, alignItems: 'center' }}>
              <Ionicons
                name={directionalIcon('arrow-forward')}
                size={iconSize.sm}
                color={theme.color.brand}
              />
              <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                {toName}
              </Text>
            </Row>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <MoneyText
              exact
              amount={amount}
              currency={currency as CurrencyCode}
              locale={locale}
              variant="body"
              mode="plain"
              tone={onPress ? 'brand' : undefined}
            />
            {dateText ? (
              <Text variant="micro" tone="muted">
                {dateText}
              </Text>
            ) : null}
          </View>
          {onPress ? (
            <Ionicons
              name={directionalIcon('chevron-forward')}
              size={iconSize.md}
              color={theme.color.textMuted}
            />
          ) : null}
        </Row>
      </Tile>
    </Pressable>
  );
}
