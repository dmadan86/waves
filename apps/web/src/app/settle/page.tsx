'use client';

/**
 * Settling up, in the browser (ADR-007).
 *
 * The debts shown are @waves/core's, simplified to the fewest payments that
 * square everybody (the same `who pays whom` the group page draws). Recording a
 * payment is not performing it: the ledger tracks what people say they paid,
 * made real only when whoever was paid confirms. Every write is a SECURITY
 * DEFINER RPC — nothing here writes a balance, and the server recomputes what it
 * is handed rather than trusting it (TDR §4).
 *
 * The pay link, when a rail publishes one, is built by @waves/core so the phone
 * and the browser hand off to UPI the same way. A rail with no published link is
 * the ordinary case, not a failure — you record that you paid in cash instead.
 */

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import {
  computeLedger,
  memberName,
  type Expense,
  type GroupRow,
  type MemberRow,
  type Settlement,
} from '@waves/api-client';
import {
  buildPaymentUri,
  checkPartialAmount,
  formatMinorInput,
  parseMinorInput,
  PartialCheck,
  remainderAfter,
  sanitiseMinorInput,
  defaultRailForCurrency,
  familyLabel,
  familyTransfers,
  headsFor,
  hasFamilies,
  payableFor,
  railById,
  railsForCurrency,
  toMajorString,
  unitOf,
  usableFx,
  type CurrencyCode,
  confirmsFor,
} from '@waves/core';

import { AppFrame } from '@/components/AppFrame';
import { Dialog } from '@/components/Dialog';
import { Section } from '@/components/Shell';
import { SkeletonRows } from '@/components/Skeleton';
import { waves } from '@/lib/waves';
import { money } from '@/lib/money';
import { shortDate } from '@/lib/dateFormat';
import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { SettlementProofs } from '@/components/SettlementProofs';
import {
  openSettlements,
  pendingPairKey,
  receivedSettlement,
  settlementActions,
} from '@/lib/settlementActions';

export default function SettlePage() {
  return (
    <AppFrame current={Section.Settle}>
      {({ profileId }) => (
        <Suspense fallback={null}>
          <Settle profileId={profileId} />
        </Suspense>
      )}
    </AppFrame>
  );
}

function Settle({ profileId }: { profileId: string }) {
  const { t } = useStrings();
  const search = useSearchParams();
  const wantedGroup = search.get('group');

  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [membersByGroup, setMembersByGroup] = useState<Map<string, MemberRow[]>>(new Map());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [g, m] = await Promise.all([waves.myGroups(), waves.membersByGroup()]);
        if (!active) return;
        setGroups(g);
        setMembersByGroup(m);
      } catch (caught) {
        if (active)
          setError(
            friendlyError(caught, 'web.settle.load', {
              fallback: t.errors.couldNotLoad,
              offline: t.errors.offline,
            }),
          );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [t.errors.couldNotLoad, t.errors.offline]);

  // The clicked group if still present, else the one asked for in the URL, else
  // the first — derived, never a setState-in-effect that fights the URL.
  const effectiveId =
    (selectedId && groups.some((group) => group.id === selectedId) && selectedId) ||
    (wantedGroup && groups.some((group) => group.id === wantedGroup) && wantedGroup) ||
    groups[0]?.id ||
    null;

  if (loading) {
    return (
      <div className="app-body">
        <div className="app-main">
          <section className="panel">
            <SkeletonRows rows={5} />
          </section>
        </div>
        <aside className="detail" />
      </div>
    );
  }

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <h1>{t.settle.title}</h1>
        </div>

        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}

        {groups.length > 1 ? (
          <div className="people" style={{ marginBottom: 14 }}>
            {groups.map((group) => (
              <button
                key={group.id}
                type="button"
                className="chip"
                aria-pressed={group.id === effectiveId}
                onClick={() => setSelectedId(group.id)}
              >
                {group.cover_emoji ? `${group.cover_emoji} ` : ''}
                {group.name?.trim() || t.settle.pickGroup}
              </button>
            ))}
          </div>
        ) : null}

        {effectiveId ? (
          <GroupSettle
            key={effectiveId}
            group={groups.find((group) => group.id === effectiveId)!}
            members={membersByGroup.get(effectiveId) ?? []}
            profileId={profileId}
          />
        ) : (
          <section className="panel">
            <p className="muted">{t.dash.noGroups}</p>
          </section>
        )}
      </div>
      <aside className="detail" />
    </div>
  );
}

function GroupSettle({
  group,
  members,
  profileId,
}: {
  group: GroupRow;
  members: MemberRow[];
  profileId: string;
}) {
  const { t, locale } = useStrings();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [nudged, setNudged] = useState<Set<string>>(new Set());
  // A payment the payee says arrived, waiting on "Yes, received".
  const [receivedAsk, setReceivedAsk] = useState<{
    from: string;
    amount: bigint;
    currency: string;
    id: string;
  } | null>(null);
  // What the payee says arrived: the whole amount to start, lowerable to a part payment.
  const [receivedTyped, setReceivedTyped] = useState('');
  const [openSettle, setOpenSettle] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteName, setInviteName] = useState<string | null>(null);

  useEffect(() => {
    // The component is keyed by group id, so a group switch remounts with
    // loading already true; `refresh` refetches in place without blanking what
    // is on screen (the row's own button carries the busy state).
    let active = true;
    void (async () => {
      try {
        const [e, s] = await Promise.all([waves.expenses(group.id), waves.settlements(group.id)]);
        if (!active) return;
        setExpenses(e);
        setSettlements(s);
      } catch (caught) {
        if (active)
          setError(
            friendlyError(caught, 'web.settle.group', {
              fallback: t.errors.couldNotLoad,
              offline: t.errors.offline,
            }),
          );
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [group.id, t.errors.couldNotLoad, t.errors.offline]);

  const byId = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const myMemberId = members.find((member) => member.profile_id === profileId)?.id ?? null;
  const mayConfirmFor = myMemberId
    ? confirmsFor(group.units, myMemberId, (id) =>
        members.some((member) => member.id === id && member.profile_id !== null),
      )
    : new Set<string>();

  const ledger = useMemo(
    () =>
      computeLedger(
        expenses,
        settlements,
        group.default_currency,
        group.convert_to_group_currency === true,
        new Set(members.filter((m) => !m.profile_id).map((m) => m.id)),
        // Simplify off shows the real debts, as the phone does.
        group.simplify_debts !== false,
      ),
    [
      expenses,
      settlements,
      group.default_currency,
      group.convert_to_group_currency,
      group.simplify_debts,
      members,
    ],
  );

  if (loading) {
    return (
      <section className="panel">
        <SkeletonRows rows={3} />
      </section>
    );
  }

  // Families settle as one: the lines are family to family, named by their
  // settlers, so only a settler pays or collects for a family.
  const units = group.units ?? null;
  // Stored families decide the plan (as on Home), not the flag.
  const familyLens = hasFamilies(units);
  const transfers = familyLens ? familyTransfers(ledger.net, units) : ledger.transfers;
  // Your own row says "You", not the name your profile carries.
  const nameOfMember = (member: MemberRow) =>
    member.id === myMemberId ? t.add.you : memberName(member);
  const labelFor = (member: MemberRow | undefined) =>
    member
      ? familyLens
        ? familyLabel(units, member.id, nameOfMember(member))
        : nameOfMember(member)
      : t.settle.title;
  const iOwe = transfers.filter((transfer) => transfer.from === myMemberId);
  const owesMe = transfers.filter((transfer) => transfer.to === myMemberId);
  // Family settle rules (#2348): only the family's settler sees and pays the
  // family debt. Everyone else in it is told who settles for them.
  const mySettlerId =
    familyLens && myMemberId
      ? (headsFor(units, unitOf(units, myMemberId) ?? myMemberId) ?? null)
      : null;
  const settlesForMe =
    mySettlerId && mySettlerId !== myMemberId
      ? transfers.some((line) => line.from === mySettlerId || line.to === mySettlerId)
        ? byId.get(mySettlerId)
        : undefined
      : undefined;
  // Debts between two other people (or families): anyone may record that those
  // two settled outside Waves, which is what the phone offers too.
  const mine = new Set([myMemberId, mySettlerId]);
  // Families hide each other's debts (#2348); the server only lets a party record, so this is read-only.
  const others = familyLens
    ? []
    : transfers.filter((line) => !mine.has(line.from) && !mine.has(line.to));

  // A group that settles in its own currency (ADR-003 amendment) takes only that
  // currency: the server refuses anything else. A debt still in another currency
  // comes from a bill with no rate yet — shown, never offered for settling or a
  // pay link, with the bill one click away.
  const converts = group.convert_to_group_currency === true;
  const groupCurrency = group.default_currency;
  const rateless = (transfer: { currency: string }): boolean =>
    converts && transfer.currency !== groupCurrency;
  /** The bill behind a rate-less debt: one in its currency with no usable rate,
   *  preferring one both people are on. */
  const ratelessBill = (transfer: { from: string; to: string; currency: string }) => {
    const missing = expenses.filter((expense) => {
      const version = expense.currentVersion;
      return (
        !expense.deleted_at &&
        version !== null &&
        version !== undefined &&
        version.currency === transfer.currency &&
        usableFx(version.fx ?? null, version.currency, groupCurrency) === null
      );
    });
    const onIt = (expense: Expense): boolean =>
      [transfer.from, transfer.to].every(
        (member) =>
          (expense.currentVersion?.payers ?? []).some((row) => row.member_id === member) ||
          (expense.currentVersion?.shares ?? []).some((row) => row.member_id === member),
      );
    return missing.find(onIt) ?? missing[0] ?? null;
  };
  const noRateNote = (transfer: { from: string; to: string; currency: string }) => {
    const bill = ratelessBill(transfer);
    return (
      <span className="faint" style={{ marginInlineStart: 10 }}>
        {t.settle.noRateYet}
        {' · '}
        <a href={bill ? `/g/${group.id}/expense/${bill.id}` : `/g/${group.id}`}>
          {t.settle.openBill}
        </a>
      </span>
    );
  };
  // Everything still answerable, not just what is waiting to be confirmed: a
  // settlement that confirmed itself is one nobody actively agreed to, and its
  // payee may still say it never arrived.
  const pending = openSettlements(settlements);
  const confirmable = pending.filter(
    (row) => settlementActions(row, myMemberId, mayConfirmFor).canConfirm,
  );
  // A payment already marked for this line — by anyone in the paying family —
  // is waiting on its payee; offering the line again would pay it twice.
  const partyOf = (id: string) => (familyLens ? (unitOf(units, id) ?? id) : id);
  const awaiting = new Set(
    settlements
      .filter((row) => row.status === 'initiated')
      .map((row) => pendingPairKey(row.from_member_id, row.to_member_id, row.currency, partyOf)),
  );
  const isAwaiting = (transfer: { from: string; to: string; currency: string }) =>
    awaiting.has(pendingPairKey(transfer.from, transfer.to, transfer.currency, partyOf));

  // A failed initial load leaves the ledger empty, which looks identical to a
  // genuinely settled group. Skip the all-settled fallback when an error is
  // set — the main body below surfaces it — so we never tell someone they are
  // settled up when we simply could not fetch their figures.
  if (
    !error &&
    iOwe.length === 0 &&
    owesMe.length === 0 &&
    others.length === 0 &&
    !settlesForMe &&
    pending.length === 0
  ) {
    return (
      <>
        <section className="panel">
          <p className="muted">{t.settle.allSettled}</p>
        </section>
        <SettleHistory
          groupId={group.id}
          settlements={settlements}
          byId={byId}
          myMemberId={myMemberId}
        />
      </>
    );
  }

  // Refetch in place and wait for it, so callers that `await refresh()` only
  // clear their busy state once the new figures are on screen.
  async function refresh() {
    const [e, s] = await Promise.all([waves.expenses(group.id), waves.settlements(group.id)]);
    setExpenses(e);
    setSettlements(s);
  }

  /**
   * Answer a settlement, then reread the group.
   *
   * The two halves are deliberately separate. Once the RPC returns, the change
   * is committed — so a failed reread afterwards must not be reported as "could
   * not save", which would have somebody trying again to do a thing that has
   * already happened. Only the write's own failure is an error; a stale list is
   * just a stale list, and the next refresh fixes it.
   */
  async function answer(settlementId: string, how: 'confirm' | 'dispute' | 'withdraw') {
    if (how !== 'confirm') {
      const question = how === 'dispute' ? t.settle.disputeConfirm : t.settle.withdrawConfirm;
      if (!window.confirm(question)) return;
    }
    setBusy(settlementId);
    setError(null);
    try {
      if (how === 'confirm') await waves.confirmSettlement(settlementId);
      else if (how === 'dispute') await waves.disputeSettlement(settlementId);
      else await waves.cancelSettlement(settlementId);
    } catch (caught) {
      setError(
        friendlyError(caught, `web.settle.${how}`, {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
        }),
      );
      setBusy(null);
      return;
    }
    // Past this line the server has it, so nothing below may raise an error
    // about saving.
    await refresh().catch(() => undefined);
    setBusy(null);
  }

  /** Confirm every payment waiting on me, one after another so a refusal stops the run. */
  async function confirmAll() {
    if (!window.confirm(t.groupsDepth.confirmAllAsk.replace('{n}', String(confirmable.length))))
      return;
    setBusy('all');
    setError(null);
    try {
      for (const row of confirmable) await waves.confirmSettlement(row.id);
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.settle.confirmAll', {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
        }),
      );
    }
    await refresh().catch(() => undefined);
    setBusy(null);
  }

  /** The payee records a payment that reached them, as the phone does. */
  async function recordReceived() {
    if (!receivedAsk || !myMemberId) return;
    const entered = parseMinorInput(receivedTyped, receivedAsk.currency as CurrencyCode);
    if (checkPartialAmount(entered, receivedAsk.amount) !== PartialCheck.Ok) return;
    const ask = { ...receivedAsk, amount: entered as bigint };
    setReceivedAsk(null);
    setBusy(ask.from);
    setError(null);
    try {
      await waves.recordSettlement(receivedSettlement(group.id, myMemberId, ask));
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.settle.received', {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
        }),
      );
      setBusy(null);
      return;
    }
    await refresh().catch(() => undefined);
    setBusy(null);
  }

  async function nudge(toMemberId: string, currency: string) {
    setError(null);
    setInviteName(null);
    // A name-only member has no inbox: the server refuses (GHOST_NO_INBOX), so
    // do not ask it; say what is missing instead of "didn't save".
    const target = members.find((member) => member.id === toMemberId);
    if (target && !target.profile_id) {
      const name = memberName(target);
      setError(t.settle.nudgeNoContact.replace('{name}', name));
      setInviteName(name);
      return;
    }
    setBusy(toMemberId);
    try {
      await waves.nudgeToSettle({ groupId: group.id, toMemberId, currency });
      setNudged((prev) => new Set(prev).add(toMemberId));
    } catch (caught) {
      // The one-a-day server rule (ADR-010) is not a failure: the reminder they
      // are asking for has already gone today. The app says this the same way —
      // the row reads as nudged, and nobody is told off for asking twice.
      const message = caught instanceof Error ? caught.message : String(caught);
      if (message.includes('NUDGE_RATE_LIMIT')) {
        setNudged((prev) => new Set(prev).add(toMemberId));
      } else {
        setError(
          friendlyError(caught, 'web.settle.nudge', {
            fallback: t.errors.couldNotSave,
            offline: t.errors.offline,
          }),
        );
      }
    } finally {
      setBusy(null);
    }
  }

  const receivedOver =
    receivedAsk !== null &&
    checkPartialAmount(
      parseMinorInput(receivedTyped, receivedAsk.currency as CurrencyCode),
      receivedAsk.amount,
    ) === PartialCheck.Over;

  return (
    <>
      <Dialog
        open={receivedAsk !== null}
        onClose={() => setReceivedAsk(null)}
        title={
          receivedAsk
            ? t.settle.receivedAsk
                .replace('{amount}', money(receivedAsk.amount, receivedAsk.currency, locale))
                .replace('{name}', labelFor(byId.get(receivedAsk.from)))
            : ''
        }
      >
        {receivedAsk ? (
          <div className="detail-field">
            <span className="k">{t.settle.amountLabel}</span>
            <input
              className="split-input"
              inputMode="decimal"
              aria-label={t.settle.amountLabel}
              aria-invalid={receivedOver || undefined}
              aria-describedby={receivedOver ? 'received-over' : undefined}
              value={receivedTyped}
              onChange={(event) =>
                setReceivedTyped(
                  sanitiseMinorInput(event.target.value, receivedAsk.currency as CurrencyCode),
                )
              }
              style={{ width: 'min(140px, 40vw)', textAlign: 'end' }}
            />
          </div>
        ) : null}
        {receivedAsk && receivedOver ? (
          <p role="alert" id="received-over" className="error">
            {t.settle.amountOver.replace(
              '{amount}',
              money(receivedAsk.amount, receivedAsk.currency, locale),
            )}
          </p>
        ) : null}
        <div className="dlg-actions">
          <button type="button" className="btn soft" onClick={() => setReceivedAsk(null)}>
            {t.settle.cancel}
          </button>
          <button
            type="button"
            className="btn"
            disabled={
              !receivedAsk ||
              checkPartialAmount(
                parseMinorInput(receivedTyped, receivedAsk.currency as CurrencyCode),
                receivedAsk.amount,
              ) !== PartialCheck.Ok
            }
            onClick={() => void recordReceived()}
          >
            {t.settle.receivedYes}
          </button>
        </div>
      </Dialog>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      {!familyLens && group.simplify_debts === false ? (
        <p className="faint">{t.groupsDepth.simplifyOff}</p>
      ) : null}
      {settlesForMe ? (
        <p className="muted">
          {t.groupsDepth.familySettles.replace('{name}', memberName(settlesForMe))}
        </p>
      ) : null}
      {inviteName ? (
        <Link className="btn soft" href={`/g/${group.id}/invite`}>
          {t.settle.nudgeInvite.replace('{name}', inviteName)}
        </Link>
      ) : null}

      {iOwe.length > 0 ? (
        <section className="panel">
          <div className="panel-head">
            <h2>{t.settle.youOweHead}</h2>
          </div>
          <div className="list">
            {iOwe.map((transfer) => {
              const payee = byId.get(transfer.to);
              const rowKey = `${transfer.to}-${transfer.currency}`;
              const noRate = rateless(transfer);
              const waiting = isAwaiting(transfer);
              const open = !noRate && !waiting && openSettle === rowKey;
              return (
                <div key={rowKey}>
                  <div className="item" style={{ cursor: 'default' }}>
                    <span className="grow">
                      <span className="title">{labelFor(payee)}</span>
                      {noRate ? (
                        <span className="faint" style={{ display: 'block' }}>
                          {t.settle.noRateHint.replace('{currency}', groupCurrency)}
                        </span>
                      ) : null}
                    </span>
                    <span className="amount neg">
                      {money(transfer.amount, transfer.currency, locale)}
                    </span>
                    {noRate ? (
                      noRateNote(transfer)
                    ) : waiting ? (
                      <span className="faint" style={{ marginInlineStart: 10 }}>
                        {t.settle.pendingHead}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn"
                        style={{ marginInlineStart: 10 }}
                        onClick={() => setOpenSettle(open ? null : rowKey)}
                      >
                        {t.settle.settleUp}
                      </button>
                    )}
                  </div>
                  {open && myMemberId && payee ? (
                    <SettleForm
                      group={group}
                      payee={payee}
                      fromMemberId={myMemberId}
                      amount={transfer.amount}
                      currency={transfer.currency}
                      onCancel={() => setOpenSettle(null)}
                      onRecorded={async () => {
                        setOpenSettle(null);
                        await refresh();
                      }}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {owesMe.length > 0 ? (
        <section className="panel">
          <div className="panel-head">
            <h2>{t.settle.owesYouHead}</h2>
          </div>
          <div className="list">
            {owesMe.map((transfer) => {
              const payer = byId.get(transfer.from);
              const isNudged = nudged.has(transfer.from);
              return (
                <div
                  key={`${transfer.from}-${transfer.currency}`}
                  className="item"
                  style={{ cursor: 'default' }}
                >
                  <span className="grow">
                    <span className="title">{labelFor(payer)}</span>
                  </span>
                  <span className="amount pos">
                    {money(transfer.amount, transfer.currency, locale)}
                  </span>
                  {rateless(transfer) ? (
                    noRateNote(transfer)
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn soft"
                        style={{ marginInlineStart: 10 }}
                        disabled={isNudged || busy === transfer.from}
                        onClick={() => void nudge(transfer.from, transfer.currency)}
                      >
                        {isNudged ? t.settle.nudged : t.settle.nudge}
                      </button>
                      {isAwaiting(transfer) ? (
                        // Already marked and waiting on this person: recording again would count it twice.
                        <span className="faint" style={{ marginInlineStart: 10 }}>
                          {t.settle.pendingHead}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn soft"
                          style={{ marginInlineStart: 6 }}
                          disabled={busy === transfer.from}
                          onClick={() => {
                            setReceivedTyped(
                              formatMinorInput(transfer.amount, transfer.currency as CurrencyCode),
                            );
                            setReceivedAsk({
                              from: transfer.from,
                              amount: transfer.amount,
                              currency: transfer.currency,
                              id: crypto.randomUUID(),
                            });
                          }}
                        >
                          {t.settle.received}
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {others.length > 0 ? (
        <section className="panel">
          <div className="panel-head">
            <h2>{t.groupsDepth.othersHead}</h2>
          </div>
          <p className="faint">{t.groupsDepth.othersBody}</p>
          <div className="list">
            {others.map((transfer) => {
              const payer = byId.get(transfer.from);
              const payee = byId.get(transfer.to);
              const rowKey = `other-${transfer.from}-${transfer.to}-${transfer.currency}`;
              return (
                <div key={rowKey}>
                  <div className="item" style={{ cursor: 'default' }}>
                    <span className="grow">
                      <span className="title">
                        {t.groupsDepth.othersPays
                          .replace('{from}', labelFor(payer))
                          .replace('{to}', labelFor(payee))}
                      </span>
                    </span>
                    <span className="amount">
                      {money(transfer.amount, transfer.currency, locale)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {pending.length > 0 ? (
        <section className="panel">
          <div className="panel-head">
            <h2>{t.settle.pendingHead}</h2>
            {confirmable.length > 1 ? (
              <button
                type="button"
                className="btn"
                disabled={busy !== null}
                onClick={() => void confirmAll()}
              >
                {busy === 'all'
                  ? t.groupsDepth.confirmingAll
                  : t.groupsDepth.confirmAll.replace('{n}', String(confirmable.length))}
              </button>
            ) : null}
          </div>
          <div className="list">
            {pending.map((settlement) => {
              const actions = settlementActions(settlement, myMemberId, mayConfirmFor);
              // The row is about the other person: whoever is not the reader.
              const other = byId.get(
                actions.canConfirm || actions.canDispute
                  ? settlement.from_member_id
                  : settlement.to_member_id,
              );
              const working = busy === settlement.id;
              return (
                <div key={settlement.id} className="item" style={{ cursor: 'default' }}>
                  <span className="grow">
                    <span className="title">{other ? nameOfMember(other) : t.settle.title}</span>
                  </span>
                  <span className="amount">
                    {money(BigInt(settlement.amount), settlement.currency, locale)}
                  </span>
                  <span className="pending-actions">
                    {/* Whose move it is, whenever it is not the reader's. The
                        payer sees it beside their own withdraw button; somebody
                        watching sees it alone. */}
                    {!actions.canConfirm && !actions.canDispute ? (
                      <span className="faint">
                        {other
                          ? t.settle.waitingConfirm.replace('{name}', memberName(other))
                          : t.settle.pendingHead}
                      </span>
                    ) : null}
                    {actions.canConfirm ? (
                      <button
                        type="button"
                        className="btn"
                        disabled={working}
                        onClick={() => void answer(settlement.id, 'confirm')}
                      >
                        {working ? t.settle.confirming : t.settle.confirm}
                      </button>
                    ) : null}
                    {actions.canDispute ? (
                      <button
                        type="button"
                        className="btn soft"
                        disabled={working}
                        onClick={() => void answer(settlement.id, 'dispute')}
                      >
                        {working ? t.settle.disputing : t.settle.dispute}
                      </button>
                    ) : null}
                    {actions.canWithdraw ? (
                      <button
                        type="button"
                        className="btn soft"
                        disabled={working}
                        onClick={() => void answer(settlement.id, 'withdraw')}
                      >
                        {working ? t.settle.withdrawing : t.settle.withdraw}
                      </button>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <SettleHistory
        groupId={group.id}
        settlements={settlements}
        byId={byId}
        myMemberId={myMemberId}
      />
    </>
  );
}

const HISTORY_PREVIEW = 5;

/** Every payment recorded in the group, newest first, with its proof screenshots. */
function SettleHistory({
  groupId,
  settlements,
  byId,
  myMemberId,
}: {
  groupId: string;
  settlements: Settlement[];
  byId: Map<string, MemberRow>;
  myMemberId: string | null;
}) {
  const { t, locale } = useStrings();
  const g = t.groupsDepth;
  const [all, setAll] = useState(false);
  const rows = settlements
    .filter((row) => row.status !== 'cancelled')
    .sort((a, b) => b.initiated_at.localeCompare(a.initiated_at));
  const shown = all ? rows : rows.slice(0, HISTORY_PREVIEW);
  const statusLabel = (status: string): string =>
    status === 'confirmed' || status === 'settled'
      ? g.statusConfirmed
      : status === 'auto_confirmed'
        ? g.statusAuto
        : status === 'disputed'
          ? g.statusDisputed
          : g.statusWaiting;
  const name = (id: string): string => {
    const member = byId.get(id);
    return member ? (member.id === myMemberId ? t.add.you : memberName(member)) : t.settle.title;
  };
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{g.historyHead}</h2>
      </div>
      {rows.length === 0 ? (
        <p className="muted">{g.historyEmpty}</p>
      ) : (
        <div className="list">
          {shown.map((row) => (
            <div key={row.id}>
              <div className="item" style={{ cursor: 'default' }}>
                <span className="grow">
                  <span className="title">
                    {g.historyLine
                      .replace('{from}', name(row.from_member_id))
                      .replace('{to}', name(row.to_member_id))}
                  </span>
                  <span className="meta">
                    {shortDate(row.initiated_at, locale)} · {statusLabel(row.status)}
                  </span>
                </span>
                <span className="amount">{money(BigInt(row.amount), row.currency, locale)}</span>
              </div>
              <SettlementProofs
                groupId={groupId}
                settlementId={row.id}
                isParty={
                  myMemberId !== null &&
                  (row.from_member_id === myMemberId || row.to_member_id === myMemberId)
                }
              />
            </div>
          ))}
        </div>
      )}
      {rows.length > HISTORY_PREVIEW ? (
        <button type="button" className="btn soft" onClick={() => setAll((open) => !open)}>
          {all ? g.showLess : g.seeAll}
        </button>
      ) : null}
    </section>
  );
}

/** Pick a rail, hand off to it when it has a link, and record the payment. */
function SettleForm({
  group,
  payee,
  fromMemberId,
  amount: owed,
  currency,
  onCancel,
  onRecorded,
}: {
  group: GroupRow;
  payee: MemberRow;
  fromMemberId: string;
  amount: bigint;
  currency: string;
  onCancel: () => void;
  onRecorded: () => Promise<void>;
}) {
  const { t, locale } = useStrings();
  // The ways to pay back follow the group's currency — the one thing about a
  // group everybody chose on purpose — rather than a country on its row.
  const rails = useMemo(() => railsForCurrency(group.default_currency), [group.default_currency]);
  // What this payee is actually reachable on, and only then the currency's
  // default. Starting from the country meant offering a UPI intent to somebody
  // whose handle is a PayID, which builds a link no app will answer.
  const payable = useMemo(() => payableFor(payee), [payee]);
  const [rail, setRail] = useState<string>(
    () => payable?.rail ?? defaultRailForCurrency(group.default_currency),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What is being paid now: all of it to start with, lowerable to a part payment.
  const [typed, setTyped] = useState(() => formatMinorInput(owed, currency as CurrencyCode));
  const amount = parseMinorInput(typed, currency as CurrencyCode);
  const check = checkPartialAmount(amount, owed);
  // The idempotency key for this settlement attempt. Minted once when the form
  // opens and held stable, so a Record the user taps twice — or retries after a
  // dropped connection — is deduped server-side rather than recording the
  // payment twice. Rolled forward only after a payment actually records, so the
  // next settlement is a new one and not a replay of this one.
  const [mutationId, setMutationId] = useState<string>(() => crypto.randomUUID());

  const handle = payable?.handle ?? '';
  const railInfo = railById(rail);
  const needsHandle = railInfo ? railInfo.handle !== 'none' : false;

  // A converting group takes only its own currency (the server refuses the
  // rest). The list never opens this form for such a debt; this is the floor.
  const blocked = group.convert_to_group_currency === true && currency !== group.default_currency;

  const payLink =
    handle && needsHandle && !blocked
      ? buildPaymentUri(
          {
            railId: rail,
            handle,
            payeeName: memberName(payee),
            amount,
            currency: currency as CurrencyCode,
            note: `Waves ${group.name ?? ''}`.trim(),
          },
          (value, code) => toMajorString({ minor: value, currency: code }),
        )
      : null;

  async function record() {
    if (blocked || check !== PartialCheck.Ok) return;
    setSaving(true);
    setError(null);
    try {
      await waves.recordSettlement({
        groupId: group.id,
        fromMemberId,
        toMemberId: payee.id,
        amount,
        rail,
        currency,
        clientMutationId: mutationId,
      });
      // Recorded: any further settlement to this person is a new payment, so
      // roll the key forward. (This form unmounts on success, but a fresh key
      // keeps a reused instance from replaying the payment just made.)
      setMutationId(crypto.randomUUID());
      await onRecorded();
    } catch (caught) {
      // A failed attempt keeps the same key, so the retry the user is about to
      // make is deduped rather than recording a second payment.
      setError(
        friendlyError(caught, 'web.settle.record', {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
        }),
      );
      setSaving(false);
    }
  }

  return (
    <div className="settle-form">
      <label style={{ display: 'block', marginBottom: 10 }}>
        <span className="k" style={{ display: 'block', marginBottom: 6 }}>
          {t.settle.howPaid}
        </span>
        <select
          className="split-input"
          value={rail}
          onChange={(event) => setRail(event.target.value)}
          style={{ width: '100%' }}
        >
          {rails.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <div className="detail-field">
        <span className="k">{t.settle.amountLabel}</span>
        <input
          className="split-input"
          inputMode="decimal"
          aria-label={t.settle.amountLabel}
          aria-invalid={check === PartialCheck.Over || undefined}
          aria-describedby={check === PartialCheck.Over ? 'settle-over' : undefined}
          value={typed}
          onChange={(event) => {
            setTyped(sanitiseMinorInput(event.target.value, currency as CurrencyCode));
            // A different amount is a different payment, so not a replay of the last try.
            setMutationId(crypto.randomUUID());
          }}
          style={{ width: 'min(140px, 40vw)', textAlign: 'end' }}
        />
      </div>
      {check === PartialCheck.Over ? (
        <p role="alert" id="settle-over" className="error">
          {t.settle.amountOver.replace('{amount}', money(owed, currency, locale))}
        </p>
      ) : check === PartialCheck.Ok && amount < owed ? (
        <p className="faint">
          {t.settle.left.replace('{amount}', money(remainderAfter(owed, amount), currency, locale))}
        </p>
      ) : null}

      {needsHandle && !handle ? (
        <p className="faint">{t.settle.noHandle.replace('{name}', memberName(payee))}</p>
      ) : null}

      {payLink ? (
        <a
          className="btn soft block"
          href={payLink.uri}
          target="_blank"
          rel="noreferrer"
          style={{ marginTop: 10 }}
        >
          {t.settle.payWith.replace('{rail}', railInfo?.label ?? rail)}
        </a>
      ) : null}

      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}

      <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
        <button
          type="button"
          className="btn"
          onClick={() => void record()}
          disabled={saving || check !== PartialCheck.Ok}
        >
          {saving ? t.settle.recording : t.settle.record}
        </button>
        <button type="button" className="btn soft" onClick={onCancel} disabled={saving}>
          {t.settle.cancel}
        </button>
      </div>
    </div>
  );
}
