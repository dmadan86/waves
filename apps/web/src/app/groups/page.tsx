'use client';

/**
 * Every group, which the browser could reach only by already knowing a URL.
 *
 * The dashboard shows the ones with money moving in them; this is the shelf.
 * Archived groups are included behind a toggle rather than hidden for good —
 * archiving is "off my list", not "deleted", and a trip you archived in March
 * is exactly the thing somebody comes looking for in September.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

import type { BalanceRow, GroupRow, MemberRow } from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { SkeletonRows } from '@/components/Skeleton';
import { waves } from '@/lib/waves';
import { plural } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { signedMoney } from '@/lib/money';
import { sortRows, topNet, type ListSort, type Net } from '@/lib/listSort';
import { Users } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

export default function GroupsPage() {
  return (
    <AppFrame current={Section.Groups}>
      {({ query, profileId }) => <Groups query={query} profileId={profileId} />}
    </AppFrame>
  );
}

function Groups({ query, profileId }: { query: string; profileId: string }) {
  const { t, locale } = useStrings();
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [members, setMembers] = useState<Map<string, MemberRow[]>>(new Map());
  const [balances, setBalances] = useState<BalanceRow[]>([]);
  const [sort, setSort] = useState<ListSort>('money');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  /** Bumped by the retry button; re-running the effect is the whole retry. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        // Everything, archived included: the toggle below is a filter over what
        // is already here, so flipping it is instant rather than a round trip.
        const [rows, byGroup, mine] = await Promise.all([
          waves.allGroups(),
          waves.membersByGroup(),
          // A failed balance read must not hide the shelf: rows just show no amount.
          waves.myBalances(profileId).catch(() => [] as BalanceRow[]),
        ]);
        if (!active) return;
        setBalances(mine);
        setGroups(rows);
        setMembers(byGroup);
        setError(null);
      } catch (caught) {
        // Without this, a failed request reads as "you have no groups" — the
        // most alarming sentence this page could show somebody who has ten.
        if (active)
          setError(
            friendlyError(caught, 'web.groups.load', {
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
  }, [attempt, profileId, t.errors.couldNotLoad, t.errors.offline]);

  const q = query.trim().toLowerCase();
  const netsOf = useMemo(() => {
    const map = new Map<string, Net[]>();
    for (const row of balances) {
      const list = map.get(row.group_id) ?? [];
      list.push({ currency: row.currency, net: BigInt(row.balance) });
      map.set(row.group_id, list);
    }
    return map;
  }, [balances]);
  const { live, archived } = useMemo(() => {
    const matching = q
      ? groups.filter((group) => (group.name ?? '').toLowerCase().includes(q))
      : groups;
    const sorted = sortRows(
      matching.map((group) => ({
        group,
        name: group.name?.trim() || t.join.aGroup,
        at: group.created_at,
        nets: netsOf.get(group.id) ?? [],
      })),
      sort,
    ).map((entry) => entry.group);
    return {
      live: sorted.filter((group) => !group.archived_at),
      archived: sorted.filter((group) => group.archived_at),
    };
  }, [groups, q, sort, netsOf, t.join.aGroup]);

  const row = (group: GroupRow) => {
    const count = members.get(group.id)?.filter((member) => !member.left_at).length ?? 0;
    return (
      <Link key={group.id} href={`/g/${group.id}`} className="item">
        <span
          className="avatar"
          aria-hidden
          data-cover={group.cover_color ?? undefined}
          style={{ width: 38, height: 38 }}
        >
          {group.cover_emoji ?? '👥'}
        </span>
        <span className="grow">
          <span className="title">{group.name?.trim() || t.join.aGroup}</span>
          <span className="meta">
            {plural(locale, count, t.groups.memberCount)}
            {group.archived_at ? ` · ${t.groups.archivedTag}` : ''}
          </span>
        </span>
        {netCell(netsOf.get(group.id) ?? [], group.default_currency)}
      </Link>
    );
  };

  const netCell = (nets: Net[], fallback: string) => {
    const top = topNet(nets);
    if (!top)
      return (
        <span className="amount zero">{nets.length > 0 ? t.groupsList.settled : fallback}</span>
      );
    const owed = top.net > 0n;
    return (
      <span className={`amount ${owed ? 'pos' : 'neg'}`}>
        {signedMoney(top.net, top.currency, locale)}
      </span>
    );
  };

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <h1>{t.groups.title}</h1>
          <Link className="btn" href="/new">
            {t.groups.newGroup}
          </Link>
        </div>

        <label className="field row-field">
          <span className="field-label">{t.groupsList.sortLabel}</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as ListSort)}>
            <option value="money">{t.groupsList.sortMoney}</option>
            <option value="name">{t.groupsList.sortName}</option>
            <option value="recent">{t.groupsList.sortRecent}</option>
          </select>
        </label>

        <section className="panel">
          {loading ? (
            <SkeletonRows rows={5} />
          ) : error ? (
            <>
              <p role="alert" className="error">
                {error}
              </p>
              <button
                type="button"
                className="btn soft"
                onClick={() => {
                  setLoading(true);
                  setAttempt((n) => n + 1);
                }}
              >
                {t.errors.tryAgain}
              </button>
            </>
          ) : live.length === 0 ? (
            <EmptyState
              Icon={Users}
              title={t.groups.empty}
              body={t.groups.emptyBody}
              action={{ label: t.groups.newGroup, href: '/new' }}
            />
          ) : (
            <div className="list">{live.map(row)}</div>
          )}
        </section>

        <section className="panel" hidden={Boolean(error)}>
          <button type="button" className="btn soft" onClick={() => setShowArchived((on) => !on)}>
            {showArchived ? t.groups.hideArchived : t.groups.showArchived}
          </button>
          {showArchived ? (
            archived.length === 0 ? (
              <p className="faint" style={{ marginBlockStart: 12 }}>
                {t.groups.archivedEmpty}
              </p>
            ) : (
              <div className="list" style={{ marginBlockStart: 12 }}>
                {archived.map(row)}
              </div>
            )
          ) : null}
        </section>
      </div>
      <aside className="detail" />
    </div>
  );
}
