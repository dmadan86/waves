'use client';

/**
 * The dashboard — the whole ledger at a glance, styled after the reference.
 *
 * Every number here is the server's, read under the reader's own session
 * (ADR-013): "my groups" is the groups RLS returns, "my balance" is the row
 * for my member in each. Balances are totalled per currency and never across
 * them (`totalsByCurrency`, ADR-004) — a mixed total would be money in no
 * currency at all.
 */

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Users } from 'lucide-react';

import {
  groupLabel,
  type ActivityGroup,
  type ActivityRow,
  type BalanceRow,
  type GroupRow,
  type MemberRow,
  type PersonBalanceRow,
} from '@waves/api-client';
import { totalsByCurrency, type CurrencyTotals } from '@waves/core';

import scenicHero from '@/assets/scenic-hero.webp';
import scenicNight from '@/assets/scenic-hero-night.webp';
import { waves } from '@/lib/waves';
import { SkeletonRows } from '@/components/Skeleton';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { PurposePrompt } from '@/components/PurposePicker';
import { ValueTick } from '@/components/ValueTick';
import { money, signedMoney } from '@/lib/money';
import { activityAmount, describeActivity, VerbIcon, type ExpenseFigures } from '@/lib/activity';
import { buildFeed, loadFeedExtras } from '@/lib/globalFeed';
import { fill, plural } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { Eye, EyeOff } from 'lucide-react';
import { rankNeeds } from '@/lib/needsYou';

interface GroupNet {
  group: GroupRow;
  /** My net per currency in this group; usually one entry. */
  totals: CurrencyTotals[];
  members: MemberRow[];
  pending: boolean;
}

export function Overview({ profileId, query }: { profileId: string; query: string }) {
  const { t, locale } = useStrings();

  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [myBalances, setMyBalances] = useState<BalanceRow[]>([]);
  const [membersByGroup, setMembersByGroup] = useState<Map<string, MemberRow[]>>(new Map());
  const [activity, setActivity] = useState<(ActivityRow & { group: ActivityGroup | null })[]>([]);
  const [pendingGroups, setPendingGroups] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [figures, setFigures] = useState<ExpenseFigures>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [people, setPeople] = useState<PersonBalanceRow[]>([]);
  // Storage can be blocked (private window); the eye then just forgets. The page
  // only draws after its data loads on the client, so reading it here is safe.
  const [hidden, setHidden] = useState(() => {
    try {
      return (
        typeof localStorage !== 'undefined' && localStorage.getItem('waves.hideBalances') === '1'
      );
    } catch {
      return false;
    }
  });
  const toggleHidden = () => {
    const next = !hidden;
    setHidden(next);
    try {
      localStorage.setItem('waves.hideBalances', next ? '1' : '0');
    } catch {
      /* not persisted */
    }
  };
  const shownMoney = (minor: bigint, currency: string) =>
    hidden ? t.groupsList.hiddenAmount : money(minor, currency, locale);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [g, b, m, a, pending] = await Promise.all([
          waves.myGroups(),
          waves.myBalances(profileId),
          waves.membersByGroup(),
          waves.recentActivity(40),
          waves.pendingSettlements(),
        ]);
        if (!active) return;
        setGroups(g);
        setMyBalances(b);
        setMembersByGroup(m);
        setActivity(a);
        setPendingGroups(new Set(pending.map((row) => row.group_id)));
        // Additive: without it the Needs you list just shows group payments.
        waves
          .peopleBalances()
          .then((rows) => active && setPeople(rows))
          .catch(() => undefined);
        // Comments and expense names are additions: losing them keeps the plain feed.
        try {
          const extras = await loadFeedExtras(a);
          const built = buildFeed(
            a,
            extras.comments,
            [...m.values()].flat() as never,
            extras.expenses,
          );
          if (active) {
            setActivity(built.rows);
            setNames(built.names);
            setFigures(built.figures);
          }
        } catch {
          /* keep the plain feed */
        }
      } catch (caught) {
        if (active)
          setError(
            friendlyError(caught, 'web.overview.load', {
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
  }, [profileId, t.errors.couldNotLoad, t.errors.offline]);

  // My balance per group, per currency — the number the group row shows.
  const byGroup = useMemo(() => {
    const map = new Map<string, BalanceRow[]>();
    for (const row of myBalances) {
      const list = map.get(row.group_id);
      if (list) list.push(row);
      else map.set(row.group_id, [row]);
    }
    return map;
  }, [myBalances]);

  const groupNets = useMemo<GroupNet[]>(() => {
    return groups.map((group) => {
      const rows = byGroup.get(group.id) ?? [];
      const totals = totalsByCurrency(
        rows.map((row) => [row.currency, BigInt(row.balance)] as const),
      );
      return {
        group,
        totals,
        members: membersByGroup.get(group.id) ?? [],
        pending: pendingGroups.has(group.id),
      };
    });
  }, [groups, byGroup, membersByGroup, pendingGroups]);

  // Overall, totalled per currency and never across them.
  //
  // Scoped to the groups this screen is actually showing, which is not what
  // `myBalances` returns: that reads `group_balances` with no join to `groups`
  // at all, and RLS hands back rows for every group the reader is a member of —
  // archived ones, and deleted ones too, since a delete is a tombstone that
  // leaves the balances in place (ADR-004). So the hero was quietly totalling
  // groups that are not on the list beneath it, including ones the reader had
  // deleted. The sum and the rows now come from the same set.
  const overall = useMemo(() => {
    const shown = new Set(groups.map((group) => group.id));
    return totalsByCurrency(
      myBalances
        .filter((row) => shown.has(row.group_id))
        .map((row) => [row.currency, BigInt(row.balance)] as const),
    );
  }, [myBalances, groups]);

  // The hero's single answer: the currency the reader is furthest from square
  // in leads, the rest fold into "+N more". Net, never a sum across currencies
  // (ADR-004) — the largest |net| just decides which one gets the big line.
  const heroTotals = useMemo(() => {
    const abs = (n: bigint) => (n < 0n ? -n : n);
    return overall
      .filter((e) => e.net !== 0n)
      .sort((a, b) => (abs(a.net) > abs(b.net) ? -1 : abs(a.net) < abs(b.net) ? 1 : 0));
  }, [overall]);
  const heroTop = heroTotals[0] ?? null;
  const heroRest = Math.max(heroTotals.length - 1, 0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groupNets;
    return groupNets.filter((entry) =>
      groupLabel(entry.group, entry.members, profileId).toLowerCase().includes(q),
    );
  }, [groupNets, query, profileId]);

  const filteredActivity = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activity;
    return activity.filter((entry) =>
      describeActivity(entry, profileId, names).toLowerCase().includes(q),
    );
  }, [activity, query, profileId, names]);

  const needs = rankNeeds(people, 5);
  const pendingList = groups.filter((group) => pendingGroups.has(group.id));

  if (loading) {
    return <OverviewSkeleton />;
  }

  if (error) {
    return (
      <div className="app-body">
        <div className="app-main">
          <p className="error">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-body">
      <ScenicBand />
      <div className="app-main">
        <PageHeader
          title={t.dash.overviewTitle}
          actions={
            <button
              type="button"
              className="icon-btn"
              aria-pressed={hidden}
              aria-label={hidden ? t.groupsList.showBalance : t.groupsList.hideBalance}
              onClick={toggleHidden}
            >
              {hidden ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          }
        />

        <PurposePrompt profileId={profileId} />

        {/* One dominant answer instead of four boxes of equal weight: are you
            up, down, or square. The per-group rows below carry the detail. */}
        {groups.length > 0 ? (
          heroTop ? (
            <section className={`hero ${heroTop.net > 0n ? 'hero-owed' : 'hero-owe'}`}>
              <div className="hero-label">
                {heroTop.net > 0n ? t.dash.youGetBack : t.dash.youNeedToPay}
              </div>
              <div className="hero-amount">
                <ValueTick
                  text={shownMoney(heroTop.net < 0n ? -heroTop.net : heroTop.net, heroTop.currency)}
                />
              </div>
              {heroRest > 0 ? (
                <div className="hero-extra">{plural(locale, heroRest, t.dash.moreCurrencies)}</div>
              ) : null}
            </section>
          ) : (
            <section className="hero hero-flat">
              <div className="hero-amount hero-flat-line">{t.dash.allSettled}</div>
            </section>
          )
        ) : null}

        {needs.length > 0 || pendingList.length > 0 ? (
          <section className="panel">
            <div className="panel-head">
              <h2>{t.groupsList.needsYou}</h2>
            </div>
            <div className="list">
              {pendingList.map((group) => (
                <Link key={group.id} href={`/settle?group=${group.id}`} className="item">
                  <span className="unread-dot" aria-hidden />
                  <span className="grow">
                    <span className="title">
                      {fill(t.groupsList.pendingConfirm, {
                        group: group.name?.trim() || t.join.aGroup,
                      })}
                    </span>
                  </span>
                </Link>
              ))}
              {needs.map((need) => (
                <Link
                  key={`${need.key}-${need.currency}`}
                  href={`/friends/${encodeURIComponent(need.key)}`}
                  className="item"
                >
                  <span className="grow">
                    <span className="title">
                      {fill(need.collect ? t.groupsList.nameOwesYou : t.groupsList.youOweName, {
                        name: need.name,
                      })}
                    </span>
                    <span className="meta">
                      {need.collect ? t.groupsList.collect : t.groupsList.pay}
                    </span>
                  </span>
                  <span className={`amount ${need.collect ? 'pos' : 'neg'}`}>
                    {shownMoney(need.amount, need.currency)}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <section className="panel">
          <div className="panel-head">
            <h2>{t.dash.yourGroups}</h2>
          </div>
          {filtered.length === 0 ? (
            <EmptyState
              Icon={Users}
              title={t.dash.noGroups}
              action={{ label: t.groups.newGroup, href: '/new' }}
            />
          ) : (
            <div className="list">
              {filtered.map((entry) => {
                const label = groupLabel(entry.group, entry.members, profileId);
                // Show a currency the user is not square in first, so a group
                // owing in one currency never reads as settled by the other.
                const nonZero = entry.totals.filter((total) => total.net !== 0n);
                const top = nonZero[0] ?? entry.totals[0] ?? null;
                const moreCurrencies = Math.max(nonZero.length - 1, 0);
                return (
                  <Link key={entry.group.id} href={`/g/${entry.group.id}`} className="item">
                    <span
                      className="tile-emoji"
                      aria-hidden
                      data-cover={entry.group.cover_color ?? undefined}
                    >
                      {entry.group.cover_emoji ?? '💫'}
                    </span>
                    <span className="grow">
                      <span className="title">{label}</span>
                      <span className="meta">
                        {plural(locale, entry.members.length, t.dash.membersCount)}
                        {moreCurrencies > 0
                          ? ` · ${plural(locale, moreCurrencies, t.dash.moreCurrencies)}`
                          : ''}
                      </span>
                    </span>
                    {entry.pending ? (
                      <span className="unread-dot" role="img" aria-label={t.settle.pendingHead} />
                    ) : null}
                    <NetAmount
                      total={top}
                      locale={locale}
                      settledLabel={t.dash.settledUp}
                      hidden={hidden ? t.groupsList.hiddenAmount : null}
                    />
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
      <aside className="detail home-panel" aria-label={t.dash.recentActivity}>
        <section className="panel">
          <div className="panel-head">
            <h2>{t.dash.recentActivity}</h2>
          </div>
          {filteredActivity.length === 0 ? (
            <p className="muted">{t.dash.noActivity}</p>
          ) : (
            <div className="list">
              {filteredActivity.slice(0, 8).map((entry) => {
                const figure = activityAmount(entry, figures);
                return (
                  <div key={entry.id} className="item" style={{ cursor: 'default' }}>
                    <span className="tile-emoji" aria-hidden>
                      <VerbIcon verb={entry.verb} />
                    </span>
                    <span className="grow">
                      <span className="title" style={{ fontWeight: 500, whiteSpace: 'normal' }}>
                        {describeActivity(entry, profileId, names)}
                      </span>
                      <span className="meta">
                        {entry.group?.name?.trim() ? entry.group.name : ''}
                      </span>
                    </span>
                    {figure ? (
                      <span className="amount">{money(figure.minor, figure.currency, locale)}</span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}

/** The phone Home's photo header, behind the title and balance card, fading into the page. */
function ScenicBand() {
  return (
    <div className="scenic" aria-hidden>
      <Image
        className="scenic-day"
        src={scenicHero}
        alt=""
        fill
        priority
        sizes="(min-width: 1280px) 900px, 100vw"
      />
      <Image
        className="scenic-night"
        src={scenicNight}
        alt=""
        fill
        sizes="(min-width: 1280px) 900px, 100vw"
      />
    </div>
  );
}

/**
 * The dashboard's shape held open while the numbers load — same grid, same
 * card sizes, so the real content drops in without the layout jumping. Purely
 * decorative, so it's hidden from the accessibility tree.
 */
function OverviewSkeleton() {
  return (
    <div className="app-body" aria-hidden>
      <ScenicBand />
      <div className="app-main">
        <div className="page-head">
          <span className="sk sk-sub" />
        </div>

        <div className="hero">
          <span className="sk sk-line" style={{ width: 96 }} />
          <span className="sk sk-line" style={{ height: 38, width: 190, marginTop: 6 }} />
        </div>

        {[0, 1].map((panel) => (
          <section key={panel} className="panel">
            <div className="panel-head">
              <span className="sk sk-head" />
            </div>
            <SkeletonRows rows={3} />
          </section>
        ))}
      </div>
    </div>
  );
}

function NetAmount({
  total,
  locale,
  settledLabel,
  hidden,
}: {
  total: CurrencyTotals | null;
  locale: string;
  settledLabel: string;
  hidden: string | null;
}) {
  if (!total || total.net === 0n) {
    return <span className="amount zero">{settledLabel}</span>;
  }
  if (hidden) return <span className="amount zero">{hidden}</span>;
  const positive = total.net > 0n;
  return (
    <span className={`amount ${positive ? 'pos' : 'neg'}`}>
      {signedMoney(total.net, total.currency, locale)}
    </span>
  );
}
