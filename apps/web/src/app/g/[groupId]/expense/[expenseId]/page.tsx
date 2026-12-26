'use client';

/**
 * One expense, in full.
 *
 * Who paid and who owes what are read straight off the current version — the
 * server already computed and wrote them, so this screen never re-derives a
 * share (TDR §4). Delete, restore and every dispute action go through an RPC in
 * @waves/api-client; the tables are read-only to clients (ADR-004). A dispute
 * moves no number — it is a claim everyone sees until somebody edits.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';

import { parseSplitParams, type GroupUnits, type UnitsParams } from '@waves/core';
import {
  nameOf,
  type DisputeRow,
  type Expense,
  type ExpenseVersionSummary,
  type Member,
} from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { ExpenseComments } from '@/components/ExpenseComments';
import { ExpenseHistory } from '@/components/ExpenseHistory';
import { ExpenseReceipts } from '@/components/ExpenseReceipts';
import { Section } from '@/components/Shell';
import { SkeletonRows } from '@/components/Skeleton';
import { memberLabel } from '@/lib/memberLabel';
import { waves } from '@/lib/waves';
import { money } from '@/lib/money';
import { coordLabel, mapsUrl } from '@/lib/geo';
import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { showFlash } from '@/lib/flash';
import { groupSharesByFamily } from '@/lib/families';
import { itemizedRows } from '@/lib/itemizedLines';
import { MapPin } from 'lucide-react';
import { fill } from '@/i18n';
import { fxView } from '@/lib/expenseRowTools';

export default function ExpensePage() {
  const params = useParams<{ groupId: string; expenseId: string }>();
  const { groupId, expenseId } = params;

  return (
    <AppFrame current={Section.Groups}>
      {({ profileId }) => (
        // Keyed on the expense, for the same reason the group screen is keyed
        // on the group: Next keeps this route mounted when only the id in the
        // path changes, so without it the last expense's payers, history,
        // disputes and comments all render under the new expense's name while
        // the reads are in flight — and a comment read that failed for one
        // expense would keep hiding a good one for the next, because the failed
        // state is rendered before the loaded one. Remounting is the reset.
        <ExpenseDetail
          key={expenseId}
          groupId={groupId}
          expenseId={expenseId}
          profileId={profileId}
        />
      )}
    </AppFrame>
  );
}

function ExpenseDetail({
  groupId,
  expenseId,
  profileId,
}: {
  groupId: string;
  expenseId: string;
  profileId: string;
}) {
  const { t, locale } = useStrings();
  const router = useRouter();

  const [expense, setExpense] = useState<Expense | null>(null);
  // Everyone who was ever in the group: a bill keeps naming a member after they
  // leave. `members` is who is in it now, for anything that acts on the present.
  const [everyone, setEveryone] = useState<Member[]>([]);
  const members = everyone.filter((m) => !m.left_at);
  const [units, setUnits] = useState<GroupUnits | null>(null);
  const [homeCurrency, setHomeCurrency] = useState<string | null>(null);
  const [versions, setVersions] = useState<ExpenseVersionSummary[]>([]);
  const [disputes, setDisputes] = useState<DisputeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    const [e, m, v, d, g] = await Promise.all([
      waves.expense(expenseId),
      waves.allMembers(groupId),
      waves.expenseVersions(expenseId),
      waves.disputes(groupId),
      waves.group(groupId),
    ]);
    setUnits(g?.units ?? null);
    setHomeCurrency(g?.default_currency ?? null);
    setExpense(e);
    setEveryone(m);
    setVersions(v);
    setDisputes(d.filter((row) => row.expense_id === expenseId));
  }, [expenseId, groupId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await load();
      } catch (caught) {
        if (active)
          setError(
            friendlyError(caught, 'web.expense.load', {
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
  }, [load, t.errors.couldNotLoad, t.errors.offline]);

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
        await load();
      } catch (caught) {
        setError(
          friendlyError(caught, 'web.expense.action', {
            fallback: t.errors.couldNotSave,
            offline: t.errors.offline,
          }),
        );
      } finally {
        setBusy(false);
        setConfirmDelete(false);
      }
    },
    [load, t.errors.couldNotSave, t.errors.offline],
  );

  if (loading) {
    return (
      <div className="app-body" aria-hidden>
        <div className="app-main">
          <section className="panel">
            <div className="panel-head">
              <span className="sk sk-head" />
            </div>
            <SkeletonRows rows={4} />
          </section>
        </div>
        <aside className="detail" />
      </div>
    );
  }

  const version = expense?.currentVersion ?? null;
  if (!expense || !version) {
    return (
      <div className="app-body">
        <div className="app-main">
          <div className="panel">
            {/* A failed load is not a missing expense: say what went wrong
                (offline, couldn't load) rather than that it is gone. */}
            {error ? (
              <p role="alert" className="error">
                {error}
              </p>
            ) : (
              <h2>{t.expense.notFound}</h2>
            )}
            <Link className="btn soft" href={`/g/${groupId}`} style={{ marginTop: 12 }}>
              {t.dash.openGroup}
            </Link>
          </div>
        </div>
        <aside className="detail" />
      </div>
    );
  }

  const byId = new Map(everyone.map((m) => [m.id, m]));
  const nameFor = (id: string) => {
    const member = byId.get(id);
    return member
      ? memberLabel(member, profileId, t.add.you, t.group.memberLeft)
      : nameOf(fallback(id));
  };
  const currency = version.currency;
  const deleted = Boolean(expense.deleted_at);
  const fx = homeCurrency
    ? fxView(BigInt(version.amount), currency, homeCurrency, version.fx)
    : null;

  const myMember = members.find((m) => m.profile_id === profileId) ?? null;
  const isAdmin = myMember?.role === 'admin';
  const openDispute = disputes.find((d) => d.status === 'open') ?? null;
  const myOpenDispute = openDispute && myMember && openDispute.member_id === myMember.id;

  let unitsSplit: UnitsParams | null = null;
  if (version.split_type === 'units') {
    try {
      const parsed = parseSplitParams(version.split_params);
      if (parsed.kind === 'units') unitsSplit = parsed;
    } catch {
      // An unreadable snapshot reads as a flat list.
    }
  }

  const itemLines = itemizedRows(version.split_type, version.split_params);

  const splitKind = version.split_type as keyof typeof t.expense.splitKind;
  const splitLabel = t.expense.splitKind[splitKind] ?? version.split_type;

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <div>
            <h1>
              {version.description}
              {deleted ? <span className="pill-badge">{t.expense.deletedBadge}</span> : null}
              {openDispute ? (
                <span className="pill-badge warn">{t.expense.disputedBadge}</span>
              ) : null}
              {version.reimbursable ? (
                <span className="pill-badge">{t.expense.workBadge}</span>
              ) : null}
            </h1>
            <div className="sub">
              {version.expense_date} · {splitLabel}
            </div>
          </div>
          <div className="amount" style={{ fontSize: 22 }}>
            {money(BigInt(version.amount), currency, locale)}
          </div>
        </div>
        {fx ? (
          <div className="sub" style={{ marginBottom: 10 }}>
            {`= ${money(fx.minor, fx.currency, locale)} · ${fill(t.parityPages.fxViewAt, { rate: fx.rate })}`}
          </div>
        ) : null}

        {/* Where it happened (A43), when the author attached one — a link to
            the point in maps. Absent otherwise. */}
        {version.location ? (
          <section className="panel">
            <div className="panel-head">
              <h2>{t.location.label}</h2>
            </div>
            <a
              className="item"
              href={mapsUrl(version.location)}
              target="_blank"
              rel="noreferrer"
              style={{ display: 'flex', alignItems: 'center', gap: 8 }}
            >
              <MapPin size={18} strokeWidth={1.75} aria-hidden />
              <span className="grow">
                <span className="title">
                  {version.location.name?.trim() || coordLabel(version.location)}
                </span>
              </span>
              <span className="muted">{t.location.openMap}</span>
            </a>
          </section>
        ) : null}

        <section className="panel">
          <div className="panel-head">
            <h2>{t.expense.paidBy}</h2>
          </div>
          <div className="list">
            {version.payers.map((payer) => (
              <div key={payer.member_id} className="item" style={{ cursor: 'default' }}>
                <span className="grow">
                  <span className="title">{nameFor(payer.member_id)}</span>
                </span>
                <span className="amount">{money(BigInt(payer.amount), currency, locale)}</span>
              </div>
            ))}
          </div>
        </section>

        {itemLines.length > 0 ? (
          <section className="panel">
            <div className="panel-head">
              <h2>{splitLabel}</h2>
            </div>
            <div className="list">
              {itemLines.map((line, index) => (
                <div key={index} className="item" style={{ cursor: 'default' }}>
                  <span className="grow">
                    <span className="title" style={{ fontWeight: 500 }}>
                      {line.label || '—'}
                    </span>
                    <span className="meta">{line.claimers.map(nameFor).join(', ')}</span>
                  </span>
                  <span className="amount">{money(line.total, currency, locale)}</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="panel">
          <div className="panel-head">
            <h2>{t.expense.splitLabel}</h2>
          </div>
          <div className="list">
            {groupSharesByFamily(version.shares, unitsSplit, units).map((group) => (
              <div key={group.rows[0]?.member_id}>
                {group.name ? (
                  <div className="item" style={{ cursor: 'default' }}>
                    <span className="grow">
                      <span className="title">{group.name}</span>
                    </span>
                    <span className="amount neg">{money(group.total, currency, locale)}</span>
                  </div>
                ) : null}
                {group.rows.map((share) => (
                  <div
                    key={share.member_id}
                    className="item"
                    style={{ cursor: 'default', paddingInlineStart: group.name ? 16 : undefined }}
                  >
                    <span className="grow">
                      <span className="title" style={{ fontWeight: 500 }}>
                        {nameFor(share.member_id)}
                        {unitsSplit?.memberWeights?.[share.member_id] === 0.5 ? ' ½' : ''}
                      </span>
                    </span>
                    <span className={group.name ? 'amount' : 'amount neg'}>
                      {money(BigInt(share.amount), currency, locale)}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>

        {/* The bill itself, above the conversation about it — people look
            before they argue. */}
        <ExpenseReceipts
          expenseId={expenseId}
          groupId={groupId}
          version={version}
          canRemove={
            isAdmin ||
            (myMember !== null && version.payers.some((row) => row.member_id === myMember.id))
          }
        />

        {/* The thread. Its own reads and its own failure: "why is this ₹4,800"
            is the question a shared ledger exists to settle, but it is not what
            the expense is, and a comment query that fails should cost the
            conversation rather than the bill. */}
        <ExpenseComments
          groupId={groupId}
          expenseId={expenseId}
          members={members}
          myMemberId={myMember?.id ?? null}
          canModerate={isAdmin}
        />

        {/* The audit: every version after the first spells out which fields
            moved, with the image audit folded into the same timeline. */}
        <ExpenseHistory
          groupId={groupId}
          expenseId={expenseId}
          versions={versions}
          members={members}
          myMemberId={myMember?.id ?? null}
        />

        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : null}
      </div>

      <aside className="detail">
        {!deleted ? (
          <Link
            className="btn block"
            href={`/g/${groupId}/add?expense=${expenseId}`}
            style={{ marginBottom: 10 }}
          >
            {t.expense.edit}
          </Link>
        ) : null}

        {deleted ? (
          <button
            type="button"
            className="btn soft block"
            disabled={busy}
            onClick={() => void run(() => waves.restoreExpense(expenseId))}
          >
            {t.expense.restore}
          </button>
        ) : (
          <button
            type="button"
            className="btn soft block"
            disabled={busy}
            onClick={() => {
              if (confirmDelete)
                void run(() =>
                  waves.deleteExpense(expenseId).then(() => {
                    showFlash({
                      message: t.expense.deletedToast,
                      undo: { label: t.expense.undo, run: () => waves.restoreExpense(expenseId) },
                    });
                    router.replace(`/g/${groupId}`);
                  }),
                );
              else setConfirmDelete(true);
            }}
          >
            {confirmDelete ? t.expense.confirmDelete : t.expense.delete}
          </button>
        )}

        {!deleted ? (
          <div style={{ marginTop: 18 }}>
            <div className="panel-head">
              <h2>{t.expense.disputes}</h2>
            </div>

            {myOpenDispute ? (
              <button
                type="button"
                className="btn soft block"
                disabled={busy}
                onClick={() => void run(() => waves.withdrawDispute(expenseId))}
              >
                {t.expense.withdraw}
              </button>
            ) : !openDispute ? (
              <>
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t.expense.reasonPlaceholder}
                  aria-label={t.expense.reasonPlaceholder}
                  style={{ marginBottom: 10 }}
                />
                <button
                  type="button"
                  className="btn soft block"
                  disabled={busy}
                  onClick={() => void run(() => waves.disputeExpense({ expenseId, reason }))}
                >
                  {t.expense.raiseDispute}
                </button>
              </>
            ) : null}

            {openDispute ? (
              <div className="dispute-note">
                <div className="who">{nameFor(openDispute.member_id)}</div>
                {openDispute.reason ? <div className="why">“{openDispute.reason}”</div> : null}
                {isAdmin ? (
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          waves.resolveDispute({ disputeId: openDispute.id, accept: true }),
                        )
                      }
                    >
                      {t.expense.markNeedsFix}
                    </button>
                    <button
                      type="button"
                      className="btn soft"
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          waves.resolveDispute({ disputeId: openDispute.id, accept: false }),
                        )
                      }
                    >
                      {t.expense.markCorrect}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </aside>
    </div>
  );
}

function fallback(memberId: string): Member {
  return {
    id: memberId,
    group_id: '',
    profile_id: null,
    ghost_name: null,
    left_at: null,
    profile: null,
  };
}
