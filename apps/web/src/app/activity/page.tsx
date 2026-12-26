'use client';

/**
 * Everything that has happened across every group I am in, newest first.
 *
 * The overview shows the last dozen; this is the whole feed. It reads the same
 * `activity_log` rows the phone does and words each one from the reader's point
 * of view through the shared `describeActivity` (mirrors mobile), so the browser
 * and the app never narrate the same event two different ways. RLS decides which
 * rows come back — there is no group filter here to disagree with it (ADR-013).
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

import type { ExpenseFigures } from '@/lib/activity';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { SkeletonRows } from '@/components/Skeleton';
import { waves } from '@/lib/waves';
import { activityAmount, describeActivity, VerbIcon } from '@/lib/activity';
import { buildFeed, loadFeedExtras, type FeedRow } from '@/lib/globalFeed';
import { money } from '@/lib/money';
import { friendlyError } from '@/lib/errors';
import {
  inWindow,
  localDay,
  windowFor,
  withDayHeadings,
  type DatePreset,
} from '@/lib/activityFilter';
import { useStrings } from '@/i18n-context';
import { Activity } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function ActivityPage() {
  return (
    <AppFrame current={Section.Activity}>
      {({ profileId, query }) => <ActivityFeed profileId={profileId} query={query} />}
    </AppFrame>
  );
}

function ActivityFeed({ profileId, query }: { profileId: string; query: string }) {
  const { t, locale } = useStrings();
  const [rows, setRows] = useState<FeedRow[]>([]);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [figures, setFigures] = useState<ExpenseFigures>(new Map());
  const [loading, setLoading] = useState(true);
  const [preset, setPreset] = useState<DatePreset>('all');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [groupId, setGroupId] = useState('');
  const [restored, setRestored] = useState<ReadonlySet<string>>(new Set());
  const [restoring, setRestoring] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const feed = await waves.recentActivity(200);
        if (active) setRows(feed);
        // Comments and names are additions: losing them must not lose the feed.
        try {
          const [extras, byGroup] = await Promise.all([
            loadFeedExtras(feed),
            waves.membersByGroup(),
          ]);
          const built = buildFeed(
            feed,
            extras.comments,
            [...byGroup.values()].flat() as never,
            extras.expenses,
          );
          if (active) {
            setRows(built.rows);
            setNames(built.names);
            setFigures(built.figures);
          }
        } catch {
          /* keep the plain feed */
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const q = query.trim().toLowerCase();
  const groupChoices = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of rows)
      if (row.group_id && !map.has(row.group_id))
        map.set(row.group_id, row.group?.name?.trim() || t.join.aGroup);
    return [...map];
  }, [rows, t.join.aGroup]);
  const range = windowFor(preset, new Date(), custom);
  const shown = rows.filter(
    (entry) =>
      (!groupId || entry.group_id === groupId) &&
      inWindow(entry.created_at, range) &&
      (!q || describeActivity(entry, profileId, names).toLowerCase().includes(q)),
  );
  const today = localDay(new Date());
  const dayLabel = (day: string) =>
    day === today
      ? t.groupsList.today
      : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
          new Date(`${day}T12:00:00`),
        );

  async function restore(expenseId: string) {
    setRestoring(expenseId);
    setError(null);
    try {
      await waves.restoreExpense(expenseId);
      setRestored((prev) => new Set(prev).add(expenseId));
    } catch (caught) {
      setError(
        friendlyError(caught, 'web.activity.restore', {
          fallback: t.groupsList.restoreFailed,
          offline: t.errors.offline,
        }),
      );
    } finally {
      setRestoring(null);
    }
  }

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <h1>{t.activity.title}</h1>
        </div>

        <section className="panel">
          <div className="people" style={{ marginBlockEnd: 12 }}>
            <label className="field">
              <span className="field-label">{t.groupsList.dateFilter}</span>
              <select
                value={preset}
                onChange={(event) => setPreset(event.target.value as DatePreset)}
              >
                <option value="all">{t.groupsList.presetAll}</option>
                <option value="today">{t.groupsList.presetToday}</option>
                <option value="month">{t.groupsList.presetMonth}</option>
                <option value="days7">{t.groupsList.presetDays7}</option>
                <option value="days30">{t.groupsList.presetDays30}</option>
                <option value="range">{t.groupsList.presetRange}</option>
              </select>
            </label>
            {preset === 'range' ? (
              <>
                <label className="field">
                  <span className="field-label">{t.groupsList.rangeFrom}</span>
                  <input
                    type="date"
                    value={custom.from}
                    onChange={(event) => setCustom({ ...custom, from: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field-label">{t.groupsList.rangeTo}</span>
                  <input
                    type="date"
                    value={custom.to}
                    onChange={(event) => setCustom({ ...custom, to: event.target.value })}
                  />
                </label>
              </>
            ) : null}
            <label className="field">
              <span className="field-label">{t.groupsList.groupFilter}</span>
              <select value={groupId} onChange={(event) => setGroupId(event.target.value)}>
                <option value="">{t.groupsList.allGroups}</option>
                {groupChoices.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {error ? (
            <p role="alert" className="error">
              {error}
            </p>
          ) : null}
          {loading ? (
            <SkeletonRows rows={7} amount={false} />
          ) : shown.length === 0 ? (
            <EmptyState
              Icon={Activity}
              title={rows.length > 0 ? t.groupsList.noMatches : t.activity.empty}
            />
          ) : (
            <div className="list">
              {withDayHeadings(shown).map(({ row: entry, day, first }) => {
                const figure = activityAmount(entry, figures);
                const line = (
                  <>
                    <span className="tile-emoji" aria-hidden>
                      <VerbIcon verb={entry.verb} />
                    </span>
                    <span className="grow">
                      <span className="title" style={{ fontWeight: 500, whiteSpace: 'normal' }}>
                        {describeActivity(entry, profileId, names)}
                      </span>
                      <span className="meta">{entry.group?.name?.trim() ?? ''}</span>
                    </span>
                    {figure ? (
                      <span className="amount">{money(figure.minor, figure.currency, locale)}</span>
                    ) : null}
                  </>
                );
                const canRestore =
                  entry.verb === 'deleted' &&
                  entry.object_type === 'expense' &&
                  entry.object_id &&
                  !restored.has(entry.object_id);
                // A row about an expense links to it; the rest are not clickable.
                const body =
                  entry.object_type === 'expense' && entry.object_id ? (
                    <Link
                      className="item grow"
                      href={`/g/${entry.group_id}/expense/${entry.object_id}`}
                    >
                      {line}
                    </Link>
                  ) : (
                    <div className="item grow" style={{ cursor: 'default' }}>
                      {line}
                    </div>
                  );
                return (
                  <div key={entry.id}>
                    {first ? (
                      <h2 className="faint" style={{ fontSize: 13, margin: '12px 0 4px' }}>
                        {dayLabel(day)}
                      </h2>
                    ) : null}
                    <div className="item-pair">
                      {body}
                      {canRestore ? (
                        <button
                          type="button"
                          className="btn soft"
                          disabled={restoring === entry.object_id}
                          onClick={() => void restore(entry.object_id!)}
                        >
                          {restoring === entry.object_id
                            ? t.groupsList.restoring
                            : t.groupsList.restore}
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
      <aside className="detail" />
    </div>
  );
}
