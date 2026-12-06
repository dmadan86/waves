'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';

import {
  billDue,
  companySpendItems,
  flagsForEntry,
  materialiseCalendar,
  MutationKind,
  type CompanyEntry,
} from '@waves/core';

import { CompanyFrame } from '@/components/CompanyFrame';
import { EntryRow, ErrorLine, Page, useAction, useMoney } from '@/components/company/Bits';
import { Rollups } from '@/components/company/Rollups';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { pendingWords } from '@/lib/company/b5Pending';
import { useLocalized } from '@/lib/company/localized';
import {
  createReviewQueue,
  parseWaiting,
  reviewStoreKey,
  type ReviewQueue,
} from '@/lib/company/reviewQueue';
import { useVendorsData } from '@/lib/company/useVendors';
import { awaitingApprovals, memberName, useCompanyView } from '@/lib/company/view';
import { NO_QUEUE, useSync } from '@/lib/sync';

/** How long Undo stays before the change is sent (the server cannot reverse a review, so the wait is the Undo). */
const UNDO_MS = 5000;

export default function CompanyPendingPage() {
  const { groupId } = useParams<{ groupId: string }>();
  return (
    <CompanyFrame groupId={groupId}>
      <Pending groupId={groupId} />
    </CompanyFrame>
  );
}

function Pending({ groupId }: { groupId: string }) {
  const { t } = useStrings();
  const p = t.company.pending;
  const w = useLocalized(pendingWords);
  const view = useCompanyView(groupId);
  const vendors = useVendorsData(groupId);
  const fmt = useMoney(view.currency);
  const { mirror, mutate } = useSync();
  const action = useAction('web.company.review');
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [leaveNotes, setLeaveNotes] = useState<Record<string, string>>({});
  const [confirmAll, setConfirmAll] = useState(false);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [bar, setBar] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const viewerId = view.me?.id ?? null;
  const mutateRef = useRef(mutate);
  const viewerRef = useRef(viewerId);
  useEffect(() => {
    mutateRef.current = mutate;
    viewerRef.current = viewerId;
  });
  const unhide = (ids: readonly string[]) =>
    setHidden((prev) => new Set([...prev].filter((id) => !ids.includes(id))));

  // The queue reads the refs later, from a timer or callback, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [queue] = useState<ReviewQueue>(() =>
    createReviewQueue({
      delayMs: UNDO_MS,
      send: (item) =>
        mutateRef.current(MutationKind.CompanyEntryTransition, groupId, {
          entryId: item.entryId,
          to: item.to,
          expectedVersion: item.version,
          note: item.note ?? null,
        }),
      onSettled: (id, error) => {
        unhide([id]);
        if (error) setFailure(t.company.common.couldNotSave);
      },
      persist: (waiting) => {
        // After a batch expires, Undo covers only what is left: say so.
        setBar(waiting.length === 0 ? null : fill(w.reviewedMany, { n: waiting.length }));
        const viewer = viewerRef.current;
        if (!viewer) return;
        try {
          const key = reviewStoreKey(viewer, groupId);
          if (waiting.length > 0) sessionStorage.setItem(key, JSON.stringify(waiting));
          else sessionStorage.removeItem(key);
        } catch {
          /* storage blocked: the wait still works for this visit */
        }
      },
    }),
  );

  // Decisions a reload interrupted, for this signed-in person only.
  useEffect(() => {
    if (!viewerId) return;
    try {
      const key = reviewStoreKey(viewerId, groupId);
      const raw = sessionStorage.getItem(key);
      if (!raw) return;
      sessionStorage.removeItem(key);
      queue.recover(parseWaiting(raw));
    } catch {
      /* ignore */
    }
  }, [viewerId, groupId, queue]);

  // Leaving the page sends what is waiting. A reload keeps the stored copy and sends it on return,
  // so a decision is never dropped before the server has taken it.
  useEffect(() => {
    const q = queue;
    return () => q.flush();
  }, [queue]);

  const leave = useMemo(
    () =>
      materialiseCalendar(mirror, NO_QUEUE, { groupId, meId: view.me?.id ?? null }).leave.filter(
        (l) => l.status === 'pending' && l.memberId !== view.me?.id,
      ),
    [mirror, groupId, view.me?.id],
  );

  const spend = useMemo(
    () => (view.isOwner ? companySpendItems(view.entries, vendors.vendors.lines) : []),
    [view.isOwner, view.entries, vendors.vendors.lines],
  );

  if (!view.isAdmin) return <Page title={p.title}>{null}</Page>;

  const all = awaitingApprovals(view).filter((e) => !hidden.has(e.id));
  const requests = view.isOwner
    ? view.entries
        .filter((e) => e.kind === 'pool_request' && !e.deleted)
        .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn))
    : [];
  const live = view.members.filter((m) => !m.left_at);
  const name = (id: string): string =>
    memberName(
      live.find((m) => m.id === id),
      t.company.common.someone,
    );
  const flagsOf = (e: CompanyEntry) =>
    flagsForEntry(e, view.entries, view.policies, view.receiptEntryIds, spend);

  const add = (
    entries: readonly CompanyEntry[],
    to: 'approved' | 'rejected',
    message: string,
    why?: string,
  ) => {
    if (entries.length === 0) return;
    setFailure(null);
    setHidden((prev) => new Set([...prev, ...entries.map((e) => e.id)]));
    queue.add(
      entries.map((e) => ({
        entryId: e.id,
        to,
        version: e.version,
        ...(why ? { note: why } : {}),
      })),
    );
    const n = queue.waiting().length;
    // Undo cancels everything still waiting, so the message says how much that is.
    setBar(n === entries.length ? message : fill(w.reviewedMany, { n }));
  };
  const undo = () => {
    unhide(queue.undoAll());
    setBar(null);
  };

  // Bulk: synced and nothing over policy (a missing receipt alone is not). A blocked claim is never in it.
  const bulk = all.filter((e) => !e.pending && flagsOf(e).every((f) => f.code === 'RECEIPT'));
  const bulkTotal = bulk.reduce((sum, e) => sum + e.amount, 0n);

  const reject = (entry: CompanyEntry) => {
    const why = note.trim();
    if (!why) return;
    setRejecting(null);
    setNote('');
    add([entry], 'rejected', fill(w.rejectedOne, { name: name(entry.memberId) }), why);
  };

  const decide = (id: string, approve: boolean): Promise<boolean> =>
    action.run(() =>
      mutate(MutationKind.CompanyLeaveDecide, groupId, {
        id,
        approve,
        note: leaveNotes[id]?.trim() || null,
      }),
    );

  const empty = all.length === 0 && requests.length === 0 && leave.length === 0 && !bar;
  return (
    <Page title={p.title}>
      <ErrorLine message={action.error ?? failure} />
      {bar ? (
        <p
          className="panel"
          role="status"
          style={{ display: 'flex', gap: 8, alignItems: 'center' }}
        >
          <span className="grow">{bar}</span>
          <button type="button" className="btn soft" onClick={undo}>
            {w.undo}
          </button>
        </p>
      ) : null}
      {all.length > 0 ? (
        <section className="panel">
          <h2>{`${p.approvals} · ${all.length}`}</h2>
          {bulk.length > 1 && !view.suspended ? (
            confirmAll ? (
              <div role="group" aria-label={w.approveAllShown}>
                <p>
                  <strong>
                    {fill(w.approveAllTitle, { n: bulk.length, amount: fmt(bulkTotal) })}
                  </strong>
                </p>
                {all.length > bulk.length ? (
                  <p className="faint">
                    {fill(w.approveAllSkipped, { n: all.length - bulk.length })}
                  </p>
                ) : null}
                <button
                  type="button"
                  className="btn brand"
                  onClick={() => {
                    setConfirmAll(false);
                    add(bulk, 'approved', fill(w.approvedMany, { n: bulk.length }));
                  }}
                >
                  {p.approve}
                </button>{' '}
                <button type="button" className="btn soft" onClick={() => setConfirmAll(false)}>
                  {t.company.common.cancel}
                </button>
              </div>
            ) : (
              <button type="button" className="btn soft" onClick={() => setConfirmAll(true)}>
                {w.approveAllShown}
              </button>
            )
          ) : null}
          {all.map((entry) => {
            const flags = flagsOf(entry);
            const hints = [
              billDue(entry, view.entries, view.policies, view.receiptEntryIds)
                ? w.noBillYet
                : null,
              flags.some((f) => f.code !== 'RECEIPT' && f.code !== 'COMPANY_CAP')
                ? `! ${w.policyFlagged}`
                : null,
              flags.some((f) => f.code === 'COMPANY_CAP') ? `! ${w.capOver}` : null,
            ].filter(Boolean);
            // One tap approves; a blocked or unsynced claim still opens the full view.
            const quick = !entry.pending && !flags.some((f) => f.effect === 'block');
            return (
              <div key={entry.id}>
                <EntryRow
                  view={view}
                  entry={entry}
                  groupId={groupId}
                  extra={
                    hints.length > 0 ? <span className="faint">{hints.join(' · ')}</span> : null
                  }
                />
                {view.suspended ? null : rejecting === entry.id ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      reject(entry);
                    }}
                  >
                    <input
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder={p.rejectNote}
                      aria-label={p.rejectNote}
                      maxLength={500}
                    />{' '}
                    <button type="submit" className="btn" disabled={!note.trim()}>
                      {p.rejectConfirm}
                    </button>{' '}
                    <button type="button" className="btn soft" onClick={() => setRejecting(null)}>
                      {t.company.common.cancel}
                    </button>
                  </form>
                ) : (
                  <div style={{ display: 'flex', gap: 8, padding: '4px 0 8px' }}>
                    {quick ? (
                      <button
                        type="button"
                        className="btn brand"
                        aria-label={`${p.approve}: ${name(entry.memberId)}, ${fmt(entry.amount)}`}
                        onClick={() =>
                          add(
                            [entry],
                            'approved',
                            fill(w.approvedOne, { name: name(entry.memberId) }),
                          )
                        }
                      >
                        {p.approve}
                      </button>
                    ) : null}
                    {!entry.pending ? (
                      <button
                        type="button"
                        className="btn soft"
                        onClick={() => setRejecting(entry.id)}
                      >
                        {p.reject}
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ) : null}

      {leave.length > 0 ? (
        <section className="panel">
          <h2>{p.leave}</h2>
          {leave.map((l) => (
            <div key={l.id} className="item">
              <span className="grow">
                <span className="title">{name(l.memberId)}</span>
                <span className="meta">
                  {l.startDay} – {l.endDay} · {l.kind}
                  {l.halfDay ? ` · ${p.halfDay}` : ''}
                </span>
                {view.suspended ? null : (
                  <input
                    value={leaveNotes[l.id] ?? ''}
                    onChange={(event) =>
                      setLeaveNotes((prev) => ({ ...prev, [l.id]: event.target.value }))
                    }
                    placeholder={w.decisionNote}
                    aria-label={`${w.decisionNote}: ${name(l.memberId)}`}
                    maxLength={500}
                  />
                )}
              </span>
              {view.suspended ? null : (
                <>
                  <button
                    type="button"
                    className="btn brand"
                    disabled={action.busy}
                    onClick={() => void decide(l.id, true)}
                  >
                    {p.leaveApprove}
                  </button>
                  <button
                    type="button"
                    className="btn soft"
                    disabled={action.busy}
                    onClick={() => void decide(l.id, false)}
                  >
                    {p.leaveDecline}
                  </button>
                </>
              )}
            </div>
          ))}
        </section>
      ) : null}

      {requests.length > 0 ? (
        <section className="panel">
          <h2>{p.budgetRequests}</h2>
          {requests.map((r) => (
            <div key={r.id} className="item">
              <span className="grow">
                <span className="title">{name(r.memberId)}</span>
                {r.note ? <span className="meta">{r.note}</span> : null}
              </span>
              <span>{fmt(r.amount)}</span>
            </div>
          ))}
        </section>
      ) : null}

      <Rollups groupId={groupId} />

      {empty ? (
        <section className="panel">
          <strong>{p.none}</strong>
          <p className="faint">{p.noneBody}</p>
        </section>
      ) : null}
    </Page>
  );
}
