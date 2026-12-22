'use client';

/**
 * What to do with the bills a departed member was on. Their share of each bill
 * can stay, be shared among who is left, or the whole bill split afresh; every
 * amount comes from @waves/core's `computeShares`, so a re-split always adds up
 * to the bill. Undo restores the whole batch.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

import type { Expense, Member } from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { SkeletonRows } from '@/components/Skeleton';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import {
  buildResplitItem,
  classifyDepartedExpenses,
  departedIds,
  type ResplitMode,
} from '@/lib/departedResplit';
import { friendlyError } from '@/lib/errors';
import { money } from '@/lib/money';
import { waves } from '@/lib/waves';

export default function DepartedPage() {
  return (
    <AppFrame current={Section.Groups}>
      {({ profileId }) => <Departed profileId={profileId} />}
    </AppFrame>
  );
}

function Departed({ profileId }: { profileId: string }) {
  const { t, locale } = useStrings();
  const s = t.groupsPeople;
  const { groupId, memberId } = useParams<{ groupId: string; memberId: string }>();
  const [members, setMembers] = useState<Member[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<ResplitMode>('share_equally');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ batchId: string; count: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [m, e] = await Promise.all([waves.allMembers(groupId), waves.expenses(groupId)]);
    setMembers(m);
    setExpenses(e);
  }, [groupId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await load();
      } catch (caught) {
        if (active)
          setError(
            friendlyError(caught, 'web.departed.load', {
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

  const departed = members.find((member) => member.id === memberId) ?? null;
  const me = members.find((member) => member.profile_id === profileId && !member.left_at);
  const iAmAdmin = me?.role === 'admin';
  const candidates = useMemo(() => {
    const { equal, custom } = classifyDepartedExpenses(
      expenses,
      memberId,
      me?.id,
      departedIds(members),
    );
    return [...equal, ...custom].filter((candidate) => !candidate.noneRemaining);
  }, [expenses, memberId, me?.id, members]);
  const items = candidates
    .filter((candidate) => selected.has(candidate.expense.id))
    .flatMap((candidate) => buildResplitItem(candidate, memberId, mode) ?? []);
  const allSelected = candidates.length > 0 && selected.size === candidates.length;

  const apply = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await waves.resplitDeparted(groupId, memberId, items, crypto.randomUUID());
      setDone({ batchId: result.batchId, count: result.count });
      setSelected(new Set());
      await load().catch(() => undefined);
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.departed.apply', {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    if (!done) return;
    setBusy(true);
    setError(null);
    try {
      const result = await waves.undoResplit(done.batchId);
      setDone(null);
      setMessage(fill(s.undone, { count: result.restored }));
      await load().catch(() => undefined);
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.departed.undo', {
          fallback: t.errors.couldNotSave,
          offline: t.errors.offline,
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const modes: [ResplitMode, string][] = [
    ['keep', s.modeKeep],
    ['share_equally', s.modeShare],
    ['proportional', s.modeProportion],
    ['equal', s.modeEqual],
  ];
  const name = departed
    ? departed.profile?.display_name?.trim() || departed.ghost_name?.trim() || t.join.someone
    : '';

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <div>
            <h1>{departed ? fill(s.departedTitle, { name }) : s.notFound}</h1>
          </div>
          <Link className="btn soft" href={`/g/${groupId}/members`}>
            {s.backToMembers}
          </Link>
        </div>

        {loading ? (
          <section className="panel">
            <SkeletonRows rows={4} />
          </section>
        ) : departed ? (
          <section className="panel">
            <p className="faint">{fill(s.departedIntro, { name })}</p>
            {!iAmAdmin ? <p className="faint">{s.resplitBlocked}</p> : null}

            <fieldset className="field" style={{ border: 0, padding: 0 }}>
              <legend className="field-label">{s.modeLabel}</legend>
              <div className="people">
                {modes.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className="chip"
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>

            {candidates.length === 0 ? (
              <p className="muted">{s.nothingToResplit}</p>
            ) : (
              <>
                <label className="field row-field">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={() =>
                      setSelected(
                        allSelected ? new Set() : new Set(candidates.map((c) => c.expense.id)),
                      )
                    }
                  />
                  <span className="field-label">{s.selectAll}</span>
                </label>
                <div className="list">
                  {candidates.map((candidate) => {
                    const version = candidate.expense.currentVersion!;
                    const id = candidate.expense.id;
                    return (
                      <label key={id} className="item" style={{ cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={selected.has(id)}
                          onChange={() =>
                            setSelected((previous) => {
                              const next = new Set(previous);
                              if (next.has(id)) next.delete(id);
                              else next.add(id);
                              return next;
                            })
                          }
                        />
                        <span className="grow">
                          <span className="title">{version.description}</span>
                          <span className="meta">
                            {version.expense_date} ·{' '}
                            {fill(s.shareOfBill, {
                              amount: money(candidate.memberShare, version.currency, locale),
                            })}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </>
            )}

            {error ? (
              <p role="alert" className="error">
                {error}
              </p>
            ) : null}
            {message ? <p role="status">{message}</p> : null}
            {done ? (
              <p role="status">
                {fill(s.applied, { count: done.count })}{' '}
                <button
                  type="button"
                  className="btn soft"
                  disabled={busy}
                  onClick={() => void undo()}
                >
                  {s.undo}
                </button>
              </p>
            ) : null}

            <button
              type="button"
              className="btn"
              disabled={busy || !iAmAdmin || items.length === 0}
              onClick={() => void apply()}
            >
              {busy ? s.applying : fill(s.apply, { count: items.length })}
            </button>
          </section>
        ) : (
          <section className="panel">
            {error ? (
              <p role="alert" className="error">
                {error}
              </p>
            ) : null}
          </section>
        )}
      </div>
      <aside className="detail" />
    </div>
  );
}
