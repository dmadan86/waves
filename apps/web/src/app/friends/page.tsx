'use client';

/**
 * Everyone you are not square with, netted across every group you share.
 *
 * The `waves_people_i_owe` RPC does the netting server-side — one row per person
 * per currency — because "what do I owe Priya, all told" spans groups and can't
 * be added up from any single one. Per currency and never across: a net that
 * mixed rupees and dollars would be money in no currency at all (ADR-004).
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

import type { PersonBalanceRow } from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { SkeletonRows } from '@/components/Skeleton';
import { initialOf } from '@/lib/memberLabel';
import { sortRows, splitTotals, type ListSort } from '@/lib/listSort';
import { waves } from '@/lib/waves';
import { money } from '@/lib/money';
import { plural } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { UserRound } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';

interface Person {
  key: string;
  name: string;
  isGhost: boolean;
  groupCount: number;
  onlyGroupId: string | null;
  memberId: string;
  /** One entry per currency this person and I are out of balance in. */
  nets: { currency: string; net: bigint }[];
}

export default function FriendsPage() {
  return <AppFrame current={Section.Friends}>{({ query }) => <Friends query={query} />}</AppFrame>;
}

function Friends({ query }: { query: string }) {
  const { t, locale } = useStrings();
  const [rows, setRows] = useState<PersonBalanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<ListSort>('money');
  const [reminded, setReminded] = useState<ReadonlySet<string>>(new Set());
  const [remindError, setRemindError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const people = await waves.peopleBalances();
        if (active) setRows(people);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const people = useMemo(() => groupByPerson(rows), [rows]);

  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      sortRows(
        (q ? people.filter((person) => person.name.toLowerCase().includes(q)) : people).map(
          (person) => ({ ...person, at: null }),
        ),
        sort,
      ),
    [people, q, sort],
  );
  const totals = useMemo(() => splitTotals(shown), [shown]);

  async function remind(person: Person) {
    const owed = person.nets.find((row) => row.net > 0n);
    if (!owed || !person.onlyGroupId) return;
    setRemindError(null);
    try {
      await waves.nudgeToSettle({
        groupId: person.onlyGroupId,
        toMemberId: person.memberId,
        currency: owed.currency,
      });
      setReminded((prev) => new Set(prev).add(person.key));
    } catch (caught) {
      // The one-a-day rule already sent today's reminder: that is "reminded", not a failure.
      if (String(caught instanceof Error ? caught.message : caught).includes('NUDGE_RATE_LIMIT'))
        setReminded((prev) => new Set(prev).add(person.key));
      else setRemindError(t.groupsList.remindFailed);
    }
  }
  const totalLine = (label: string, map: Map<string, bigint>, cls: string) =>
    map.size === 0 ? null : (
      <span>
        <span className="faint">{label} </span>
        {[...map].map(([currency, amount]) => (
          <span key={currency} className={`amount ${cls}`} style={{ marginInlineEnd: 8 }}>
            {money(amount, currency, locale)}
          </span>
        ))}
      </span>
    );

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <h1>{t.friends.title}</h1>
          {/* Above the list rather than under it: somebody who came here to
              find a person has not got a row to tap yet. */}
          <div className="head-actions">
            <Link className="btn brand" href="/friends/add">
              {t.addPerson.row}
            </Link>
            <Link className="btn soft" href="/friends/find">
              {t.person.findRow}
            </Link>
            <Link className="btn soft" href="/friends/merge">
              {t.mergePeople.entry}
            </Link>
          </div>
        </div>

        {!loading && shown.length > 0 ? (
          <section className="panel" aria-label={t.friends.title}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              {totalLine(t.groupsList.totalOwedToYou, totals.owedToMe, 'pos')}
              {totalLine(t.groupsList.totalYouOwe, totals.iOwe, 'neg')}
            </div>
            <label className="field row-field" style={{ marginBlockStart: 8 }}>
              <span className="field-label">{t.groupsList.sortLabel}</span>
              <select value={sort} onChange={(event) => setSort(event.target.value as ListSort)}>
                <option value="money">{t.groupsList.sortMoney}</option>
                <option value="name">{t.groupsList.sortName}</option>
              </select>
            </label>
          </section>
        ) : null}

        <section className="panel">
          {remindError ? (
            <p role="alert" className="error">
              {remindError}
            </p>
          ) : null}
          {loading ? (
            <SkeletonRows rows={6} />
          ) : shown.length === 0 ? (
            <EmptyState Icon={UserRound} title={t.friends.empty} />
          ) : (
            <div className="list">
              {shown.map((person) => (
                // The row is two destinations, so it cannot be one link: a
                // "Settle up" nested inside the person link would navigate to
                // the person — invalid markup that quietly swallows the action.
                <div key={person.key} className="item-pair">
                  <Link href={`/friends/${encodeURIComponent(person.key)}`} className="item grow">
                    <span className="avatar" aria-hidden style={{ width: 38, height: 38 }}>
                      {initialOf(person.name)}
                    </span>
                    <span className="grow">
                      <span className="title">{person.name}</span>
                      {person.isGhost ? (
                        <span className="chip" style={{ marginInlineStart: 6 }}>
                          {t.groupsList.notJoined}
                        </span>
                      ) : null}
                      <span className="meta">
                        {plural(locale, person.groupCount, t.friends.inGroups)}
                      </span>
                    </span>
                    <span
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-end',
                        gap: 2,
                      }}
                    >
                      {person.nets.map((row) => {
                        // Positive: they owe you. Negative: you owe them.
                        const owed = row.net > 0n;
                        return (
                          <span key={row.currency} className={`amount ${owed ? 'pos' : 'neg'}`}>
                            {money(row.net < 0n ? -row.net : row.net, row.currency, locale)}
                            <span
                              className="faint"
                              style={{ marginInlineStart: 6, fontWeight: 500 }}
                            >
                              {owed ? t.friends.owesYou : t.friends.youOwe}
                            </span>
                          </span>
                        );
                      })}
                    </span>
                  </Link>
                  {person.nets.some((row) => row.net > 0n) &&
                  person.onlyGroupId &&
                  !person.isGhost ? (
                    <button
                      type="button"
                      className="btn soft"
                      disabled={reminded.has(person.key)}
                      onClick={() => void remind(person)}
                    >
                      {reminded.has(person.key) ? t.groupsList.reminded : t.groupsList.remind}
                    </button>
                  ) : null}
                  {person.isGhost && person.onlyGroupId ? (
                    <Link className="btn soft" href={`/g/${person.onlyGroupId}/invite`}>
                      {t.groupsList.invite}
                    </Link>
                  ) : null}
                  <Link className="btn soft" href="/settle">
                    {t.friends.settleUp}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      <aside className="detail" />
    </div>
  );
}

/** One block per person, gathering their currencies; drops any that netted to zero. */
function groupByPerson(rows: readonly PersonBalanceRow[]): Person[] {
  const byPerson = new Map<string, Person>();
  for (const row of rows) {
    const net = BigInt(row.net);
    if (net === 0n) continue;
    let person = byPerson.get(row.person_key);
    if (!person) {
      person = {
        key: row.person_key,
        name: row.display_name,
        isGhost: row.is_ghost,
        groupCount: row.group_count,
        onlyGroupId: row.only_group_id,
        memberId: row.member_id,
        nets: [],
      };
      byPerson.set(row.person_key, person);
    }
    person.nets.push({ currency: row.currency, net });
  }
  return [...byPerson.values()];
}
