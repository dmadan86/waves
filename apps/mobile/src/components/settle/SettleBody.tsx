/**
 * Settling up in a group, as plainly as it can be said: one card per person you
 * settle with ("You pay Ravi" with Pay and Record cash, "Ravi pays you" with
 * Remind and Mark received, or Confirm and Not received once they say they
 * paid), and nothing else until asked.
 *
 * One home: the Balances tab. `useSettleFlow` holds the state and writes;
 * `useSettleItems` (your cards, at the top), `useSettleTail` (payments between
 * others, folded under everyone's balance), `SettleHistory` (the one-line
 * history link) and `SettleConfirm` draw them.
 *
 * Presentation only. The plan is the ledger's own (`useGroupLedger().transfers`,
 * simplified or pairwise as the group chose), reminders go through `useNudge`,
 * payments through the same hand-off + `useRecordSettlement` the screen has
 * always used (ADR-007: Waves records, it never moves money).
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
import { Callout, directionalIcon, hapticSuccess, iconSize, Row, Text, useTheme } from '@waves/ui';

import { useBlockedUsers } from '@/data/blocked';
import {
  memberLookup,
  toLedgerSnapshots,
  useGroup,
  type GroupLedger,
  useConfirmSettlement,
  useDisputeSettlement,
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
import { memberNameById } from '@/lib/memberName';
import { claimsToConfirm } from '@/lib/settleRow';
import { useToast } from '@/lib/toast';
import { DoneMoment, ListCard, StandardCard } from '@/components/standard';
import { OtherRow, RatelessRow } from '@/components/settle/SettleRows';
import { OthersFold, OwedCard, OwingCard, SquareCard } from '@/components/settle/YourSettleCards';
import { stacksActions } from '@/lib/settleRowLabels';
import { defaultSettleMethod } from '@/lib/settleMethod';
import { claimDay } from '@/lib/balancesSimple';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { PersonAvatar } from '@/components/PersonAvatar';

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
  const disputeSettlement = useDisputeSettlement(groupId);
  const toast = useToast();
  const submitGuard = useRef(createSubmitGuard(randomUUID)).current;
  const guard = useGuestGuard();

  const [error, setError] = useState<string | null>(null);
  const [showAllHistory, setShowAllHistory] = useState(false);
  // Payments between other members fold to one line until asked for.
  const [othersOpen, setOthersOpen] = useState(false);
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

  /** A claim that is no longer there (withdrawn) says so; anything else is the friendly line. */
  const onClaimError = (caught: unknown): void => {
    if (caught instanceof PaymentWithdrawnError)
      toast.show(fill(t.group.paymentWithdrawnToast, { name: caught.payerName }), 'info');
    else toast.show(friendlyError(caught, t.couldNotSave, 'settle.claim'), 'negative');
  };

  /** "Not received": the same ask-first reject the hero deck and the pending screen use. */
  const disputeClaims = async (ids: readonly string[], fromId: string): Promise<void> => {
    if (ids.length === 0 || disputeSettlement.isPending) return;
    if (guard.blockWrite()) return;
    const ok = await confirm({
      title: t.group.rejectTitle,
      body: fill(t.group.rejectBody, { name: nameOf(fromId) }),
      confirmLabel: t.group.rejectConfirm,
      cancelLabel: t.group.keep,
      tone: 'danger',
    });
    if (!ok) return;
    ids.forEach((id) => disputeSettlement.mutate(id, { onError: onClaimError }));
  };

  return {
    groupId,
    lookup,
    blockedIds,
    settlementRows: settlements.data,
    labelOf,
    addRate,
    amountsText,
    claimsFrom: (fromId: string) => claimsToConfirm(settlements.data ?? [], myMemberId, fromId),
    confirmClaims: (ids: readonly string[]) => {
      if (confirmSettlement.isPending) return;
      if (guard.blockWrite()) return;
      ids.forEach((id) =>
        confirmSettlement.mutate(id, {
          onSuccess: () => toast.show(t.group.paymentConfirmedToast),
          onError: onClaimError,
        }),
      );
    },
    disputeClaims,
    claimsBusy: confirmSettlement.isPending || disputeSettlement.isPending,
    currency,
    error,
    explainPending,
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
    owedPeople,
    owingPeople,
    pay,
    personFor,
    pickAmount,
    ratelessOwed,
    ratelessOwing,
    record,
    recordSettlement,
    othersOpen,
    setOthersOpen,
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

type Position = 'first' | 'middle' | 'last' | 'only';

/** One payment between two other members, ready to draw. */
export interface OtherTransferRow {
  readonly key: string;
  readonly transfer: PlanTransfer;
  readonly who: string;
  readonly fromName: string;
  readonly toName: string;
  readonly from?: MemberRow;
  readonly to?: MemberRow;
  readonly fromGhost: boolean;
  readonly toGhost: boolean;
}

/**
 * The settle cards as rows of the group screen's own list (so they are virtualised with it),
 * each carrying everything it draws so the row component is a pure function of its item.
 * Built by `useSettleItems` (your cards, above everyone) and `useSettleTail` (between
 * others, under everyone); drawn by `SettleItemRow`.
 */
export type SettleItem =
  | {
      readonly kind: 'settle-note';
      readonly key: string;
      readonly text: string;
      readonly done: boolean;
      /** The calm "Everyone's square" card rather than a one-line note. */
      readonly card?: boolean;
    }
  | { readonly kind: 'settle-error'; readonly key: string; readonly text: string }
  | { readonly kind: 'settle-busy'; readonly key: string }
  | {
      /** One card per person you settle with: "You pay Ravi" / "Ravi pays you". */
      readonly kind: 'settle-owed' | 'settle-owing';
      readonly key: string;
      readonly debts: PersonDebts;
      readonly name: string;
      readonly member?: MemberRow;
      readonly ghost: boolean;
      readonly pending: boolean;
      /** Their unconfirmed "I paid you" claims, for Confirm / Not received. */
      readonly toConfirm: readonly string[];
      /** The day those claims say the money moved, formatted; null with no claim. */
      readonly claimDate: string | null;
      /** The only person you pay (so the card can say it settles everything). */
      readonly onlyDebt: boolean;
      readonly disabled: boolean;
      readonly amountText: string;
      readonly groupId: string;
      readonly groupName: string;
      readonly joinToken: string | null;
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
      /** "{n} payments between others · Show", opening inline to the transfers. */
      readonly kind: 'settle-others';
      readonly key: string;
      readonly rows: readonly OtherTransferRow[];
      readonly open: boolean;
      /** Drawn as the foot of the Everyone card above it, not a card of its own. */
      readonly attached: boolean;
    };

export function isSettleItem(item: { kind: string }): item is SettleItem {
  return item.kind.startsWith('settle-');
}

/** "15 Dec": a claim's paid-on day (a bare date, read in UTC) or its recorded time. */
function claimDateText(
  claim: { readonly iso: string; readonly dayOnly: boolean } | null,
  locale: string,
): string | null {
  if (!claim) return null;
  const date = new Date(claim.dayOnly ? `${claim.iso.slice(0, 10)}T00:00:00Z` : claim.iso);
  if (Number.isNaN(date.getTime())) return null;
  return dateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(claim.dayOnly ? { timeZone: 'UTC' } : {}),
  }).format(date);
}

function buildSettleItems(flow: SettleFlow): SettleItem[] {
  const { t, locale, split, nameOf, personFor, ghostFor, isPending, claimsFrom } = flow;
  const items: SettleItem[] = [];
  const disabled = flow.recordSettlement.isPending || flow.claimsBusy;
  const nothing = split.owesMe.length === 0 && split.iOwe.length === 0 && split.others.length === 0;
  if (nothing)
    items.push({
      kind: 'settle-note',
      key: 'settle-note',
      text: flow.hasActivity ? t.balancesSimple.squareTitle : t.group.noBalancesYet,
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

  const onlyDebt = flow.owingPeople.length === 1 && flow.ratelessOwing.length === 0;
  const people = (kind: 'settle-owed' | 'settle-owing', list: readonly PersonDebts[]) =>
    // Biggest first: the ledger's own currency-aware order, never a sum across currencies.
    list.map((debts): SettleItem => {
      const member = personFor(debts.memberId);
      const toConfirm = kind === 'settle-owed' ? claimsFrom(debts.memberId) : [];
      const claims = (flow.settlementRows ?? []).filter((row) => toConfirm.includes(row.id));
      return {
        kind,
        key: `${kind}-${debts.memberId}`,
        debts,
        // Who left says so on the status line, not as a "(left)" on the name.
        name: kind === 'settle-owed' ? nameOf(debts.memberId, true) : nameOf(debts.memberId),
        member,
        ghost: ghostFor(member),
        pending: debts.amounts.some((amount) => isPending(amount.transfer)),
        toConfirm,
        claimDate: claimDateText(claimDay(claims), locale),
        onlyDebt: kind === 'settle-owing' && onlyDebt,
        disabled,
        amountText: flow.amountsText(debts.amounts),
        groupId: flow.groupId,
        groupName: flow.groupName,
        joinToken: flow.group.data?.join_token ?? null,
      };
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
        // A card of its own, like the person cards beside it.
        position: 'only',
      };
    });
  // What you pay comes first, then what you are owed: the answer to "what do I do?".
  items.push(...people('settle-owing', flow.owingPeople), ...rateless(flow.ratelessOwing, false));
  items.push(...people('settle-owed', flow.owedPeople), ...rateless(flow.ratelessOwed, true));
  if (disabled) items.push({ kind: 'settle-busy', key: 'settle-busy' });
  return items;
}

/** The payments between other members, as one folded line under everyone's balance. */
function buildSettleTail(flow: SettleFlow, attached: boolean): SettleItem[] {
  const { t, split, nameOf, personFor, ghostFor } = flow;
  if (split.others.length === 0) return [];
  return [
    {
      kind: 'settle-others',
      key: 'settle-others',
      open: flow.othersOpen,
      attached,
      rows: split.others.map((transfer) => ({
        key: `${transfer.from}-${transfer.to}-${transfer.currency}-${transfer.amount}`,
        transfer,
        who: fill(t.simplifyPaysWhom, { from: nameOf(transfer.from), to: nameOf(transfer.to) }),
        fromName: nameOf(transfer.from),
        toName: nameOf(transfer.to),
        from: personFor(transfer.from),
        to: personFor(transfer.to),
        fromGhost: ghostFor(personFor(transfer.from)),
        toGhost: ghostFor(personFor(transfer.to)),
      })),
    },
  ];
}

/** Your settle cards for the top of the Balances list. Rebuilt only when what they show changes. */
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
      flow.error,
      flow.recorded,
      flow.recordSettlement.isPending,
      flow.claimsBusy,
      flow.labelOf,
      flow.groupName,
      flow.currency,
    ],
  );
}

/**
 * The payments between others, for under everyone's balance. `attached` draws the
 * line as the foot of the Everyone card (the person lens); a family lens of
 * separate family cards gets a card of its own.
 */
export function useSettleTail(flow: SettleFlow, attached: boolean): SettleItem[] {
  return useMemo(
    () => (flow.loading ? [] : buildSettleTail(flow, attached)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `flow` is new every render; these are what the rows are made of.
    [
      flow.loading,
      flow.split,
      flow.lookup,
      flow.blockedIds,
      flow.t,
      flow.othersOpen,
      flow.labelOf,
      attached,
    ],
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
      if (item.card) return <SquareCard />;
      // No haptic here: this row also mounts when a settled group is merely opened. The success
      // haptic fires once, when the payment is written.
      return (
        <View accessibilityLiveRegion="polite" style={{ paddingVertical: theme.spacing.xs }}>
          <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
            {item.done ? <DoneMoment haptic={false} size={iconSize.md} /> : null}
            <Text variant="body" tone="muted">
              {item.text}
            </Text>
          </Row>
        </View>
      );
    }
    case 'settle-error':
      return <Callout tone="negative">{item.text}</Callout>;
    case 'settle-busy':
      return <ActivityIndicator color={theme.color.brand} />;
    case 'settle-owing':
      return <OwingCard item={item} flowRef={flowRef} />;
    case 'settle-owed':
      return <OwedCard item={item} flowRef={flowRef} />;
    case 'settle-rateless': {
      const { transfer } = item;
      return (
        <View style={{ paddingBottom: theme.spacing.sm }}>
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
        </View>
      );
    }
    case 'settle-others':
      return (
        <OthersFold
          item={item}
          onToggle={() => flowRef.current.setOthersOpen((open) => !open)}
          onOpenTransfer={() => router.push(`/group/${flowRef.current.groupId}/simplify`)}
        />
      );
  }
});

/**
 * Past payments, as one line: "Payment history · 6 payments ›". It opens in place
 * to the same rows it always showed (newest first, the first few, then See all).
 */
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
  const count = hasHistory
    ? plural(locale, history.length, t.balancesSimple.historyCount)
    : t.balancesSimple.historyNone;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t.balancesSimple.history}. ${count}`}
        accessibilityState={{
          disabled: !hasHistory,
          expanded: hasHistory ? historyOpen : undefined,
        }}
        // Nothing to open while there are no payments.
        disabled={!hasHistory}
        onPress={() => setHistoryOpen((open) => !open)}
        style={({ pressed }) => ({
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.sm,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.lg,
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Text variant="subheading" numberOfLines={1} style={{ flex: 1 }}>
          {t.balancesSimple.history}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {count}
        </Text>
        {hasHistory ? (
          <Ionicons
            name={historyOpen ? 'chevron-up' : directionalIcon('chevron-forward')}
            size={iconSize.sm}
            color={theme.color.textMuted}
          />
        ) : null}
      </Pressable>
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
