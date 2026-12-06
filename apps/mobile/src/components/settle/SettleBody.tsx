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
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';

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
  Callout,
  IconButton,
  directionalIcon,
  hapticSuccess,
  iconSize,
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
import { friendlyError } from '@/lib/errors';
import { useAuth } from '@/lib/auth';
import { useDialog } from '@/lib/dialog';
import { useGuestGuard } from '@/lib/guestGuard';
import { createSubmitGuard } from '@/lib/submitGuard';
import { router } from '@/lib/navigation';
import {
  groupDebtsByPerson,
  joinAmounts,
  type PersonAmount,
  type PersonDebts,
} from '@/lib/debtsByPerson';
import { isRatelessTransfer } from '@/lib/settleCurrency';
import { SettleConfirmSheet } from '@/components/settle/SettleConfirmSheet';
import { useAddRate } from '@/lib/useAddRate';
import { pendingPairKey, splitSettlePlan, type PlanTransfer } from '@/lib/settlePlan';
import { hasLeft, memberNameById } from '@/lib/memberName';
import { OwedStatus, claimsToConfirm, owedRowModel } from '@/lib/settleRow';
import { useToast } from '@/lib/toast';
import { DoneMoment, ListCard, StandardCard } from '@/components/standard';
import { OtherRow, PersonRow, RatelessRow } from '@/components/settle/SettleRows';
import { rowPosition, stacksActions } from '@/lib/settleRowLabels';
import { useRemind } from '@/lib/useRemind';
import { defaultSettleMethod } from '@/lib/settleMethod';
import { filterOtherTransfers, sortPeopleDebts } from '@/lib/groupBalanceList';
import { PersonAvatar } from '@/components/PersonAvatar';
import { OverflowMenu } from '@/components/OverflowMenu';
import { type MenuAnchor } from '@/components/SortMenu';

const RECORDED_BEAT_MS = 4000;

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
  const [sort, setSort] = useState<SettleSort>('amount');
  // A payment just went in: the "Payment recorded" beat shows for a few seconds. `n` is
  // the key, so a second payment inside the window plays its own beat and haptic.
  const [recorded, setRecorded] = useState<{ n: number } | null>(null);
  useEffect(() => {
    if (!recorded) return;
    const timer = setTimeout(() => setRecorded(null), RECORDED_BEAT_MS);
    return () => clearTimeout(timer);
  }, [recorded]);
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
  const record = async (transfer: PlanTransfer, rail: string, owed?: bigint): Promise<void> => {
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
            // The transfer the person tapped, so a part payment says "of" the right total (B-368).
            owed: owed ?? transfer.amount,
          });
          hapticSuccess();
          setRecorded((previous) => ({ n: (previous?.n ?? 0) + 1 }));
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

  const handOff = async (transfer: PlanTransfer, owed?: bigint): Promise<void> => {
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
      if (paid) void record(transfer, payable.rail, owed);
      return;
    }
    const recordIt = await confirm({
      title: t.misc.settlePayTitle.replace('{name}', displayName(payee)),
      body: t.misc.settlePayBody
        .replace('{rail}', railInfo?.label ?? t.misc.settleSendTo)
        .replace('{handle}', payable.handle),
      confirmLabel: t.misc.recordIt,
    });
    if (recordIt) void record(transfer, payable.rail, owed);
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
    lookup,
    blockedIds,
    settlementRows: settlements.data,
    labelOf,
    sort,
    setSort,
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
    recorded,
    // "Nothing to settle" and "nothing added yet" are different answers.
    hasActivity:
      expenses.rows.some((row) => !row.deleted_at) || (settlements.data ?? []).length > 0,
  };
}

export type SettleFlow = ReturnType<typeof useSettleFlow>;

export type SettleSort = 'amount' | 'amountLow' | 'name';

type Position = 'first' | 'middle' | 'last' | 'only';

/**
 * The settle cards as rows of the group screen's own list (so they are virtualised with it):
 * a heading per card, then one item per row, each carrying everything it draws so the row
 * component is a pure function of its item. Built by `useSettleItems`; drawn by `SettleItemRow`.
 */
export type SettleItem =
  | {
      readonly kind: 'settle-note';
      readonly key: string;
      readonly text: string;
      readonly done: boolean;
      /** The calm "All settled" card rather than a one-line note. */
      readonly card?: boolean;
    }
  | { readonly kind: 'settle-error'; readonly key: string; readonly text: string }
  | { readonly kind: 'settle-busy'; readonly key: string }
  | {
      readonly kind: 'settle-head';
      readonly key: string;
      readonly section: 'owed' | 'owe' | 'others';
      readonly title: string;
      readonly subtitle?: string;
      readonly sort: SettleSort;
      readonly setSort: (sort: SettleSort) => void;
      readonly setFilterOpen: (update: (open: boolean) => boolean) => void;
      readonly setFilterMember: (id: string | null) => void;
      readonly filterLabel: string;
      readonly filterOpen: boolean;
      readonly chips: readonly { id: string | null; label: string; selected: boolean }[];
    }
  | {
      readonly kind: 'settle-owed' | 'settle-owing';
      readonly key: string;
      readonly debts: PersonDebts;
      readonly name: string;
      readonly member?: MemberRow;
      readonly ghost: boolean;
      readonly pending: boolean;
      readonly toConfirm: readonly string[];
      readonly disabled: boolean;
      readonly amountText: string;
      readonly groupId: string;
      readonly groupName: string;
      readonly joinToken: string | null;
      readonly position: Position;
    }
  | {
      readonly kind: 'settle-rateless';
      readonly key: string;
      readonly transfer: PlanTransfer;
      readonly owed: boolean;
      readonly name: string;
      readonly member?: MemberRow;
      readonly ghost: boolean;
      readonly position: Position;
    }
  | {
      readonly kind: 'settle-other';
      readonly key: string;
      readonly transfer: PlanTransfer;
      readonly who: string;
      readonly fromName: string;
      readonly toName: string;
      readonly from?: MemberRow;
      readonly to?: MemberRow;
      readonly fromGhost: boolean;
      readonly toGhost: boolean;
      readonly position: Position;
    };

export function isSettleItem(item: { kind: string }): item is SettleItem {
  return item.kind.startsWith('settle-');
}

function buildSettleItems(flow: SettleFlow): SettleItem[] {
  const { t, sort, locale, split, nameOf, personFor, ghostFor, isPending, claimsFrom } = flow;
  const items: SettleItem[] = [];
  const disabled = flow.recordSettlement.isPending;
  const rows = <T,>(
    list: readonly T[],
    make: (row: T, position: Position, index: number) => SettleItem,
  ) =>
    list.forEach((row, index) =>
      items.push(make(row, rowPosition(index === 0, index === list.length - 1), index)),
    );
  const head = (
    section: 'owed' | 'owe' | 'others',
    title: string,
    subtitle?: string,
  ): SettleItem => ({
    kind: 'settle-head',
    key: `settle-head-${section}`,
    section,
    title,
    subtitle,
    sort,
    setSort: flow.setSort,
    setFilterOpen: flow.setFilterOpen,
    setFilterMember: flow.setFilterMember,
    filterLabel: flow.activeFilter ? nameOf(flow.activeFilter) : t.misc.settleFilterAll,
    filterOpen: flow.filterOpen,
    chips:
      section === 'others' && flow.filterOpen
        ? [null, ...flow.otherMembers].map((id) => ({
            id,
            label: id ? nameOf(id) : t.misc.settleFilterAll,
            selected: id === flow.activeFilter,
          }))
        : [],
  });
  const nothing = split.owesMe.length === 0 && split.iOwe.length === 0 && split.others.length === 0;
  if (nothing)
    items.push({
      kind: 'settle-note',
      key: 'settle-note',
      text: flow.hasActivity ? t.allSettled : t.group.noBalancesYet,
      done: flow.hasActivity,
      card: flow.hasActivity,
    });
  else if (flow.recorded)
    items.push({
      kind: 'settle-note',
      key: `settle-recorded-${flow.recorded.n}`,
      text: t.misc.paymentRecordedToast,
      done: true,
    });
  if (flow.error) items.push({ kind: 'settle-error', key: 'settle-error', text: flow.error });

  const people = (kind: 'settle-owed' | 'settle-owing', list: readonly PersonDebts[]) =>
    sortPeopleDebts(list, sort, nameOf, locale).map((debts) => {
      const member = personFor(debts.memberId);
      return {
        kind,
        key: `${kind}-${debts.memberId}`,
        debts,
        // Who left says so on the status line, not as a "(left)" on the name.
        name: kind === 'settle-owed' ? nameOf(debts.memberId, true) : nameOf(debts.memberId),
        member,
        ghost: ghostFor(member),
        pending: debts.amounts.some((amount) => isPending(amount.transfer)),
        toConfirm: kind === 'settle-owed' ? claimsFrom(debts.memberId) : [],
        disabled,
        amountText: flow.amountsText(debts.amounts),
        groupId: flow.groupId,
        groupName: flow.groupName,
        joinToken: flow.group.data?.join_token ?? null,
        position: 'middle',
      } as SettleItem;
    });
  const rateless = (list: readonly PlanTransfer[], owed: boolean): SettleItem[] =>
    list.map((transfer) => {
      const id = owed ? transfer.from : transfer.to;
      const member = personFor(id);
      return {
        kind: 'settle-rateless',
        key: `settle-rateless-${id}-${transfer.currency}-${owed}`,
        transfer,
        owed,
        name: nameOf(id),
        member,
        ghost: ghostFor(member),
        position: 'middle',
      };
    });
  // A card is its people, then its rate-less debts; the position is set over the whole card.
  const card = (
    section: 'owed' | 'owe',
    title: string,
    sub: string | undefined,
    list: SettleItem[],
  ) => {
    items.push(head(section, title, sub));
    list.forEach((item, index) => {
      const position = rowPosition(index === 0, index === list.length - 1);
      items.push('position' in item ? { ...item, position } : item);
    });
  };
  if (split.owesMe.length > 0)
    card('owed', t.group.paymentsToSettle, undefined, [
      ...people('settle-owed', flow.owedPeople),
      ...rateless(flow.ratelessOwed, true),
    ]);
  if (split.iOwe.length > 0)
    card('owe', t.misc.paymentsToMake, t.misc.settleYouOweTitle, [
      ...people('settle-owing', flow.owingPeople),
      ...rateless(flow.ratelessOwing, false),
    ]);
  if (disabled) items.push({ kind: 'settle-busy', key: 'settle-busy' });
  if (split.others.length > 0) {
    items.push(head('others', t.misc.settleBetweenOthers, t.misc.settleBetweenOthersSub));
    rows(flow.shownOthers, (transfer, position) => ({
      kind: 'settle-other',
      key: `settle-other-${transfer.from}-${transfer.to}-${transfer.currency}-${transfer.amount}`,
      transfer,
      who: fill(t.simplifyPaysWhom, { from: nameOf(transfer.from), to: nameOf(transfer.to) }),
      fromName: nameOf(transfer.from),
      toName: nameOf(transfer.to),
      from: personFor(transfer.from),
      to: personFor(transfer.to),
      fromGhost: ghostFor(personFor(transfer.from)),
      toGhost: ghostFor(personFor(transfer.to)),
      position,
    }));
  }
  return items;
}

/** The settle rows for the group list. Rebuilt only when what they show changes. */
export function useSettleItems(flow: SettleFlow): SettleItem[] {
  return useMemo(
    () => (flow.loading ? [] : buildSettleItems(flow)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `flow` is new every render; these are what the rows are made of.
    [
      flow.loading,
      flow.split,
      flow.lookup,
      flow.blockedIds,
      flow.settlementRows,
      flow.locale,
      flow.t,
      flow.sort,
      flow.activeFilter,
      flow.filterOpen,
      flow.error,
      flow.recorded,
      flow.recordSettlement.isPending,
      flow.labelOf,
      flow.groupName,
      flow.currency,
    ],
  );
}

/** The heading of a settle card: its title, the sort button, and (between others) the member filter. */
function SettleHead({ item }: { item: SettleItem & { kind: 'settle-head' } }) {
  const theme = useTheme();
  const { t } = useStrings();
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
  const others = item.section === 'others';
  return (
    <View
      style={{
        gap: theme.spacing.sm,
        paddingTop: theme.spacing.md,
        paddingBottom: theme.spacing.xs,
      }}
    >
      <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <CardHeader title={item.title} subtitle={item.subtitle} />
        </View>
        {others ? (
          <FilterPill
            label={item.filterLabel}
            onPress={() => item.setFilterOpen((open) => !open)}
            open={item.filterOpen}
          />
        ) : (
          <View ref={pillRef} collapsable={false}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={fill(t.misc.sortPill, { label: sortLabel[item.sort] })}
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
        )}
      </Row>
      {others && item.chips.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
          {item.chips.map((chip) => (
            <FilterChip
              key={chip.id ?? 'all'}
              label={chip.label}
              selected={chip.selected}
              onPress={() => {
                item.setFilterMember(chip.id);
                item.setFilterOpen(() => false);
              }}
            />
          ))}
        </View>
      ) : null}
      {others ? null : (
        <OverflowMenu
          visible={sortOpen}
          onClose={() => setSortOpen(false)}
          anchor={sortAnchor}
          items={(['amount', 'amountLow', 'name'] as const).map((value) => ({
            icon: item.sort === value ? 'checkmark' : 'swap-vertical-outline',
            label: sortLabel[value],
            onPress: () => item.setSort(value),
          }))}
        />
      )}
    </View>
  );
}

type FlowRef = { readonly current: SettleFlow };

/** One row of the settle cards. A pure function of its item, so a recycled cell on the same item does nothing. */
export const SettleItemRow = memo(function SettleItemRow({
  item,
  flowRef,
}: {
  item: SettleItem;
  flowRef: FlowRef;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  switch (item.kind) {
    case 'settle-note': {
      // No haptic here: this row also mounts when a settled group is merely opened. The success
      // haptic fires once, when the payment is written.
      const note = (
        <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
          {item.done ? <DoneMoment haptic={false} size={iconSize.md} /> : null}
          <Text variant="body" tone={item.card ? undefined : 'muted'}>
            {item.text}
          </Text>
        </Row>
      );
      return item.card ? (
        <StandardCard style={{ alignItems: 'center' }}>{note}</StandardCard>
      ) : (
        <View accessibilityLiveRegion="polite">{note}</View>
      );
    }
    case 'settle-error':
      return <Callout tone="negative">{item.text}</Callout>;
    case 'settle-busy':
      return <ActivityIndicator color={theme.color.brand} />;
    case 'settle-head':
      return <SettleHead item={item} />;
    case 'settle-owed':
      return <OwedPersonRow key={item.debts.memberId} item={item} flowRef={flowRef} />;
    case 'settle-owing': {
      const { debts, name } = item;
      const { amountText } = item;
      const pickAndRun = (run: (transfer: PlanTransfer) => unknown) =>
        void flowRef.current
          .pickAmount(debts.amounts, name)
          .then((transfer) => (transfer ? run(transfer) : undefined));
      return (
        <PersonRow
          position={item.position}
          stackTrailing={stacksActions(name.length + amountText.length, 1)}
          name={name}
          member={item.member}
          ghost={item.ghost}
          status={
            !item.member || isGhost(item.member)
              ? t.notJoinedYet
              : item.pending
                ? t.misc.settleStatusPending
                : null
          }
          hint={t.misc.settleTapPaid}
          amounts={debts.amounts}
          direction={BalanceDirection.YouOwe}
          locale={locale}
          // Already paid outside the app: the row records it, the button hands off to their payment app.
          accessibilityLabel={fill(t.misc.settleMarkPaidA11y, { name, amount: amountText })}
          onPress={() =>
            pickAndRun((transfer) =>
              flowRef.current.isPending(transfer)
                ? flowRef.current.explainPending()
                : flowRef.current.markPaid(transfer),
            )
          }
          disabled={item.disabled}
          action={
            <PayPill
              label={t.misc.settlePay}
              accessibilityLabel={fill(t.misc.settlePayA11y, { name, amount: amountText })}
              disabled={item.disabled}
              onPress={() => pickAndRun((transfer) => flowRef.current.pay(transfer))}
            />
          }
        />
      );
    }
    case 'settle-rateless': {
      const { transfer } = item;
      return (
        <RatelessRow
          position={item.position}
          stackTrailing={stacksActions(item.name.length + String(transfer.amount).length + 2, 1)}
          noRate={t.fx.noRateYet}
          addRateLabel={t.fx.addRateAction}
          name={item.name}
          member={item.member}
          ghost={item.ghost}
          amount={transfer.amount}
          currency={transfer.currency}
          direction={item.owed ? BalanceDirection.OwedToYou : BalanceDirection.YouOwe}
          locale={locale}
          onAddRate={() =>
            void flowRef.current.addRate({
              currency: transfer.currency,
              parties: [transfer.from, transfer.to],
            })
          }
        />
      );
    }
    case 'settle-other':
      return (
        <OtherRow
          position={item.position}
          who={item.who}
          fromName={item.fromName}
          toName={item.toName}
          from={item.from}
          to={item.to}
          fromGhost={item.fromGhost}
          toGhost={item.toGhost}
          amount={item.transfer.amount}
          currency={item.transfer.currency}
          locale={locale}
          onPress={() => router.push(`/group/${flowRef.current.groupId}/simplify`)}
        />
      );
  }
});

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
          <ListCard style={FLAT_LIST}>
            {shownHistory.map((row, index) => (
              <OtherRow
                key={row.id}
                divider={index > 0}
                who={fill(t.misc.settleHistoryPaid, {
                  from: nameOf(row.from_member_id),
                  to: nameOf(row.to_member_id),
                })}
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
              />
            ))}
          </ListCard>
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
            if (settleAsk.kind === 'pay') void handOff(part, settleAsk.transfer.amount);
            else void record(part, method, settleAsk.transfer.amount);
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
            <PersonAvatar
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

/** The rows sit inside the section's own card, so the list card draws no second frame. */
const FLAT_LIST = { borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent' } as const;

/** A section of compact settlement rows. */
function Card({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <StandardCard style={{ gap: theme.spacing.xs }}>{children}</StandardCard>;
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
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 32,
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
        tone={tinted ? 'brand' : 'onButtonPrimary'}
        numberOfLines={1}
        style={{ fontWeight: '700' }}
      >
        {label}
      </Text>
    </Pressable>
  );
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
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        paddingHorizontal: theme.spacing.md,
        minHeight: 32,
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
  item,
  flowRef,
}: {
  item: Extract<SettleItem, { debts: unknown }>;
  flowRef: FlowRef;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const {
    debts,
    member,
    name,
    ghost,
    pending,
    toConfirm,
    disabled,
    groupId,
    groupName,
    joinToken,
  } = item;
  const memberId = debts.memberId;
  const amounts = debts.amounts;
  const onConfirm = (ids: readonly string[]) => flowRef.current.confirmClaims(ids);
  // The row has always been the way to say "they paid me".
  const onPress = () =>
    void flowRef.current.pickAmount(amounts, name).then((transfer) => {
      if (!transfer) return;
      return flowRef.current.isPending(transfer)
        ? flowRef.current.explainPending()
        : flowRef.current.markReceived(transfer);
    });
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
    <PersonRow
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
      position={item.position}
      stackTrailing={stacksActions(name.length + amountText.length, row.remind ? 2 : 1)}
    />
  );
}
