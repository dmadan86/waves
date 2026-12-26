'use client';

/**
 * A group's repeating expenses: the rent, the broadband.
 *
 * The expenses themselves are posted by the server on their dates; this page is
 * the list of rules with pause, resume and stop. Making one, and changing its
 * amount or split, is the phone's job (the split maths and the offline queue
 * now also has a focused editor for creating and changing rules.
 * A stopped rule is final, so stopping asks first.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Repeat } from 'lucide-react';

import { Frequency, frequencyOf } from '@waves/core';
import type { GroupRecurringRow, GroupRow } from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { ConfirmDialog } from '@/components/Dialog';
import { EmptyState } from '@/components/EmptyState';
import { Section } from '@/components/Shell';
import { SkeletonRows } from '@/components/Skeleton';
import { useStrings } from '@/i18n-context';
import { fill, type WebStrings } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { shortDate } from '@/lib/dateFormat';
import { money } from '@/lib/money';
import { waves } from '@/lib/waves';

export default function RecurringPage() {
  const params = useParams<{ groupId: string }>();
  const groupId = params?.groupId ?? '';
  return (
    <AppFrame current={Section.Groups}>
      {() => <Recurring key={groupId} groupId={groupId} />}
    </AppFrame>
  );
}

function label(t: WebStrings['groupRecurring'], rule: GroupRecurringRow): string {
  switch (frequencyOf(rule)) {
    case Frequency.Weekly:
      return t.weekly;
    case Frequency.Fortnightly:
      return t.fortnightly;
    case Frequency.TwiceAMonth:
      return t.twiceAMonth;
    case Frequency.Quarterly:
      return t.quarterly;
    case Frequency.HalfYearly:
      return t.halfYearly;
    case Frequency.Yearly:
      return t.yearly;
    case Frequency.EveryNMonths:
      return fill(t.monthsInterval, { n: String(rule.interval) });
    default:
      return t.monthly;
  }
}

function Recurring({ groupId }: { groupId: string }) {
  const { t, locale } = useStrings();
  const r = t.groupRecurring;
  const [group, setGroup] = useState<GroupRow | null>(null);
  const [rules, setRules] = useState<GroupRecurringRow[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [stopping, setStopping] = useState<GroupRecurringRow | null>(null);
  const [showEnded, setShowEnded] = useState(false);

  const load = useCallback(async () => {
    const [row, list] = await Promise.all([waves.groupRow(groupId), waves.groupRecurring(groupId)]);
    setGroup(row);
    setRules(list);
  }, [groupId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await load();
      } catch (caught) {
        if (active)
          setFailed(
            friendlyError(caught, 'web.recurring.load', {
              fallback: t.errors.couldNotLoad,
              offline: t.errors.offline,
            }),
          );
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [load, t.errors.couldNotLoad, t.errors.offline]);

  const change = async (rule: GroupRecurringRow, status: 'active' | 'paused' | 'stopped') => {
    setBusy(rule.id);
    setError(null);
    try {
      await waves.setGroupRecurringStatus(rule.id, status);
      await load();
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.recurring.update', {
          fallback: r.couldNotSave,
          offline: t.errors.offline,
        }),
      );
    } finally {
      setBusy(null);
    }
  };

  if (!ready) return <SkeletonRows rows={4} />;
  if (failed)
    return (
      <p role="alert" className="error">
        {failed}
      </p>
    );

  const over = (rule: GroupRecurringRow) =>
    rule.status === 'stopped' || (rule.end_date !== null && rule.next_date > rule.end_date);
  const endedCount = rules.filter(over).length;
  // Ended rules are history: hidden until asked for, as on the phone.
  const ordered = showEnded
    ? [...rules.filter((rule) => !over(rule)), ...rules.filter(over)]
    : rules.filter((rule) => !over(rule));

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{r.title}</h1>
          <div className="sub">{group?.name?.trim() || r.sub}</div>
        </div>
        <Link className="btn" href={`/g/${groupId}/recurring/edit`}>
          {r.addRule}
        </Link>
      </div>
      <ConfirmDialog
        open={stopping !== null}
        title={stopping ? fill(r.stopConfirm, { name: stopping.description }) : ''}
        confirmLabel={r.stopYes}
        cancelLabel={r.keep}
        danger
        onConfirm={() => {
          const rule = stopping;
          setStopping(null);
          if (rule) void change(rule, 'stopped');
        }}
        onCancel={() => setStopping(null)}
      />
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <p className="sub">{r.sub}</p>
      {endedCount > 0 ? (
        <button type="button" className="btn soft" onClick={() => setShowEnded((on) => !on)}>
          {showEnded ? r.hideEnded : fill(r.showEnded, { n: String(endedCount) })}
        </button>
      ) : null}

      {ordered.length === 0 ? (
        <EmptyState Icon={Repeat} title={r.empty} />
      ) : (
        <div className="list">
          {ordered.map((rule) => {
            const ended = over(rule);
            return (
              <div
                key={rule.id}
                className="item"
                style={{ cursor: 'default', opacity: ended ? 0.6 : 1 }}
              >
                <span className="grow">
                  <span className="title">{rule.description}</span>
                  <span className="meta">
                    {label(r, rule)}
                    {' · '}
                    {ended
                      ? r.ended
                      : rule.status === 'paused'
                        ? r.paused
                        : fill(r.next, { date: shortDate(rule.next_date, locale) })}
                    {rule.last_generated_on
                      ? ` · ${fill(r.lastAdded, { date: shortDate(rule.last_generated_on, locale) })}`
                      : ''}
                  </span>
                </span>
                <span className="title">{money(BigInt(rule.amount), rule.currency, locale)}</span>
                {ended ? null : (
                  <span style={{ display: 'flex', gap: 8 }}>
                    {rule.status === 'active' ? (
                      <Link
                        className="btn soft"
                        href={`/g/${groupId}/recurring/edit?rule=${encodeURIComponent(rule.id)}`}
                      >
                        {r.edit}
                      </Link>
                    ) : null}
                    <button
                      type="button"
                      className="btn soft"
                      disabled={busy === rule.id}
                      onClick={() =>
                        void change(rule, rule.status === 'paused' ? 'active' : 'paused')
                      }
                    >
                      {rule.status === 'paused' ? r.resume : r.pause}
                    </button>
                    <button
                      type="button"
                      className="btn soft"
                      disabled={busy === rule.id}
                      onClick={() => setStopping(rule)}
                    >
                      {r.stop}
                    </button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
