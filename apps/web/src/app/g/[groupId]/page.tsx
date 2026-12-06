'use client';

/**
 * One group, in the full web client.
 *
 * The same balances the phone shows, computed by @waves/core from the same rows
 * (TDR §1): a guest's browser and the payer's phone cannot disagree about who
 * owes what.
 *
 * Three faces, as on the phone — the bills, where everyone stands, and what has
 * happened — because they are three readings of rows already loaded and
 * switching between them should not cost a navigation. The web used to show a
 * flat list of the last thirty expenses and nothing else.
 *
 * What each face is for:
 *
 * **Expenses** is the ledger, cut into months, and each row answers the
 * question somebody actually opens a ledger with — what this bill did to *my*
 * balance, not what it cost the group. The group's total keeps its place in the
 * subtitle. Deleted expenses are left out of the list, as on mobile (#945): the
 * deletion stays in Activity, which opens the expense to restore it.
 *
 * **Balances** is every member's net, then the shortest set of payments that
 * clears them.
 *
 * **Activity** is the group's own trail, read group-scoped rather than filtered
 * out of the dashboard's feed.
 */

import { useEffect, useMemo, useRef, useState, ViewTransition } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { History, MoreVertical, Receipt, Scale } from 'lucide-react';

import {
  familyBalanceItems,
  familyEmoji,
  familyLabel,
  familyTransfers,
  hasFamilies,
  myStake,
  simplifyItems,
  SimplifySide,
} from '@waves/core';
import {
  computeLedger,
  GroupType,
  type ActivityRow,
  type ExpenseComment,
  type Expense,
  type Group,
  type Member,
  type Settlement,
} from '@waves/api-client';

import { AppFrame } from '@/components/AppFrame';
import { AskSpending } from '@/components/AskSpending';
import { EmptyState } from '@/components/EmptyState';
import { PlanShare } from '@/components/PlanShare';
import { OverflowMenu, type OverflowItem } from '@/components/OverflowMenu';
import { PageHeader } from '@/components/PageHeader';
import { memberNets, spentTotals } from '@/lib/groupFigures';
import { shellStrings } from '@/i18n-shell';
import { Section } from '@/components/Shell';
import { SegmentedTabs } from '@/components/SegmentedTabs';
import { SkeletonRows } from '@/components/Skeleton';
import { memberLabel } from '@/lib/memberLabel';
import { waves } from '@/lib/waves';
import { showFlash } from '@/lib/flash';
import { matchesRowFilter, type RowFilter } from '@/lib/expenseRowTools';
import { money } from '@/lib/money';
import { groupByMonth, monthLabel } from '@/lib/ledgerFeed';
import { activityAmount, describeActivity, VerbIcon } from '@/lib/activity';
import { groupComments } from '@/lib/groupWrites';
import { commentRows, mergeFeed } from '@/lib/commentActivity';
import { fill, plural } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { localIsoDate } from '@/lib/localDate';
import { useFlagEnabled } from '@/lib/flags';

enum Face {
  Expenses = 'expenses',
  Balances = 'balances',
  Activity = 'activity',
}

export default function GroupPage() {
  const params = useParams<{ groupId: string }>();
  const groupId = params.groupId;

  return (
    <AppFrame current={Section.Groups}>
      {({ profileId, query }) => (
        // Keyed on the group. Next keeps this route mounted when only the id
        // changes, and without the key every piece of state below outlives the
        // group it belongs to: the last group's ledger renders under the new
        // group's name, and a trail that failed to load for one group hides a
        // perfectly good one for the next. Remounting is the whole reset, and
        // it costs nothing a fresh navigation would not have cost anyway.
        <GroupDetail key={groupId} groupId={groupId} profileId={profileId} query={query} />
      )}
    </AppFrame>
  );
}

function GroupDetail({
  groupId,
  profileId,
  query,
}: {
  groupId: string;
  profileId: string;
  query: string;
}) {
  const { t, locale, language } = useStrings();
  const sh = shellStrings(language);
  const router = useRouter();

  const [group, setGroup] = useState<Group | null>(null);
  // Everyone who was ever in the group, for naming the past; `members` is who is
  // in it now, for counts and anything that acts on the present.
  const [everyone, setEveryone] = useState<Member[]>([]);
  const members = useMemo(() => everyone.filter((m) => !m.left_at), [everyone]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [activity, setActivity] = useState<ActivityRow[] | null>(null);
  const [activityFailed, setActivityFailed] = useState(false);
  const [comments, setComments] = useState<ExpenseComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [face, setFace] = useState<Face>(Face.Expenses);
  // The family lens on Balances: families by default once the group has any.
  const familiesOn = useFlagEnabled('group_units');
  const [byPerson, setByPerson] = useState(false);
  const [rowFilter, setRowFilter] = useState<RowFilter>('all');
  const [openFamilies, setOpenFamilies] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let active = true;
    let redirected = false;
    void (async () => {
      try {
        // The four the ledger cannot be drawn without. The trail is not one of
        // them, so it is fetched beside this rather than inside it: in a single
        // `Promise.all` one rejected activity query took the whole page down to
        // "not your group", which is a sentence that means something else
        // entirely and would have sent somebody to ask why they were removed.
        const [g, m, e, s] = await Promise.all([
          waves.group(groupId),
          waves.allMembers(groupId),
          waves.expenses(groupId),
          waves.settlements(groupId),
        ]);
        if (!active) return;
        // A company is not a ledger of splits: it has its own screens.
        if (g?.type === GroupType.Company) {
          redirected = true;
          router.replace(`/c/${groupId}`);
          return;
        }
        setGroup(g);
        setEveryone(m);
        setExpenses(e);
        setSettlements(s);
      } catch (caught) {
        if (active)
          setError(
            friendlyError(caught, 'web.group.load', {
              fallback: t.errors.couldNotLoad,
              offline: t.errors.offline,
            }),
          );
      } finally {
        if (active && !redirected) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [groupId, router, t.errors.couldNotLoad, t.errors.offline]);

  // The group's trail, on its own errand. Failing it costs the Activity tab and
  // nothing else.
  useEffect(() => {
    let active = true;
    void waves
      .groupActivity(groupId)
      .then((rows) => {
        if (active) setActivity(rows);
      })
      .catch(() => {
        if (active) setActivityFailed(true);
      });
    // Comments are not in the trail; losing them costs only their rows.
    void groupComments(groupId)
      .then((rows) => {
        if (active) setComments(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [groupId]);

  const expenseNames = useMemo(
    () =>
      new Map(
        expenses.flatMap((e) =>
          e.currentVersion?.description ? [[e.id, e.currentVersion.description] as const] : [],
        ),
      ),
    [expenses],
  );
  const expenseFigures = useMemo(
    () =>
      new Map(
        expenses.flatMap((e) =>
          e.currentVersion
            ? [
                [
                  e.id,
                  { amount: e.currentVersion.amount, currency: e.currentVersion.currency },
                ] as const,
              ]
            : [],
        ),
      ),
    [expenses],
  );
  const feed = useMemo(
    () =>
      activity === null ? null : mergeFeed(activity, commentRows(comments, everyone, expenseNames)),
    [activity, comments, everyone, expenseNames],
  );

  // Built once per locale. Constructing an Intl formatter is expensive, and a
  // feed re-runs its headings and its dates on every render.
  const monthFormats = useMemo(
    () => ({
      sameYear: new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }),
      withYear: new Intl.DateTimeFormat(locale, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    }),
    [locale],
  );
  const dayFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    [locale],
  );
  // An instant (an activity row), unlike a bill's calendar date: read in the viewer's own zone.
  const instantFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }),
    [locale],
  );

  if (loading) {
    return (
      <div className="app-body">
        <div className="app-main">
          <div className="page-head">
            <span className="sk sk-head" />
          </div>
          <div className="panel">
            <SkeletonRows rows={6} />
          </div>
        </div>
      </div>
    );
  }

  // RLS answers "not yours" with no rows rather than an error.
  if (!group) {
    return (
      <div className="app-body">
        <div className="app-main">
          <div className="panel">
            <h2>{t.group.notYours}</h2>
            <p className="muted">{error ?? t.group.notYoursBody}</p>
          </div>
        </div>
        <aside className="detail" />
      </div>
    );
  }

  const currency = group.default_currency;
  const ledger = computeLedger(
    expenses,
    settlements,
    currency,
    group.convert_to_group_currency === true,
    new Set(everyone.filter((m) => !m.profile_id).map((m) => m.id)),
    group.simplify_debts !== false,
  );
  const byId = new Map(everyone.map((member) => [member.id, member]));
  /**
   * A member's name for a sentence about them.
   *
   * A settling payment can name somebody the member list does not have — a
   * departed member, or a row that arrived before the roster did. That has to
   * be said in the reader's language: `nameOf` answers a hardcoded English
   * "Someone", which inside an otherwise-Tamil sentence is worse than the gap
   * it fills.
   */
  // Who pays whom follows the family plan in both lenses (as on Home and
  // /settle): By person only changes how the balance rows are listed.
  const familyPlan = hasFamilies(group.units);
  const familyLens = familiesOn && familyPlan && !byPerson;
  const who = (memberId: string) => {
    const member = byId.get(memberId);
    const name = member
      ? memberLabel(member, profileId, t.add.you, t.group.memberLeft)
      : t.join.someone;
    return familyPlan ? familyLabel(group.units, memberId, name) : name;
  };
  const transfers = familyPlan ? familyTransfers(ledger.net, group.units) : ledger.transfers;
  const live = expenses.filter((expense) => !expense.deleted_at && expense.currentVersion);
  const household = group.type === GroupType.Home || group.type === GroupType.Couple;
  const hasPlaces = live.some((expense) => expense.currentVersion?.location);
  const spent = spentTotals(expenses, currency, group.convert_to_group_currency === true);
  // Everything that is not a tab. Trip reads only where there is something behind them.
  const overflow: OverflowItem[] = [
    { label: t.invite.title, href: `/g/${groupId}/invite` },
    { label: t.groupRecurring.title, href: `/g/${groupId}/recurring` },
    { label: t.groupsTools.importFile.title, href: `/g/${groupId}/import` },
    { label: t.exportData.title, href: `/g/${groupId}/export` },
    ...(group.type === GroupType.Trip ? [{ label: t.plan.title, href: `/g/${groupId}/plan` }] : []),
    ...(group.type === GroupType.Trip || household
      ? [
          {
            label: group.type === GroupType.Trip ? t.recap.title : t.recap.titleAny,
            href: `/g/${groupId}/recap`,
          },
        ]
      : []),
    ...(hasPlaces ? [{ label: t.places.title, href: `/g/${groupId}/places` }] : []),
    { label: t.groupSettings.title, href: `/g/${groupId}/settings` },
  ];

  const myMember = members.find((member) => member.profile_id === profileId) ?? null;
  const myMemberId = myMember?.id ?? null;
  const myNet = myMember ? (ledger.balances.get(myMember.id) ?? 0n) : 0n;

  const q = query.trim().toLowerCase();
  const inView = expenses.filter((expense) => {
    if (!expense.currentVersion || expense.deleted_at) return false;
    if (!matchesRowFilter(rowFilter, expense.currentVersion, myMember?.id ?? null)) return false;
    return q ? expense.currentVersion.description.toLowerCase().includes(q) : true;
  });
  const months = groupByMonth(inView);
  const markDeleted = (id: string, at: string | null) =>
    setExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, deleted_at: at } : e)));
  const removeRow = async (id: string) => {
    try {
      await waves.deleteExpense(id);
      markDeleted(id, new Date().toISOString());
      showFlash({
        message: t.expense.deletedToast,
        undo: {
          label: t.expense.undo,
          run: async () => {
            await waves.restoreExpense(id);
            markDeleted(id, null);
          },
        },
      });
    } catch {
      showFlash({ message: t.parityPages.rowFailed });
    }
  };

  return (
    <div className="app-body">
      <div className="app-main">
        <PageHeader
          title={
            <>
              {group.cover_emoji ? `${group.cover_emoji} ` : ''}
              {group.name?.trim() || t.group.yourGroup}
            </>
          }
          sub={
            <>
              {plural(locale, members.length, t.group.peopleCount)} ·{' '}
              {plural(locale, live.length, t.group.expenseCount)}
              {myNet !== 0n ? (
                <>
                  {' · '}
                  <span className={`amount ${myNet > 0n ? 'pos' : 'neg'}`}>
                    {`${myNet > 0n ? '+' : '−'}${money(myNet < 0n ? -myNet : myNet, currency, locale)}`}
                  </span>
                </>
              ) : null}
            </>
          }
        />
        {transfers[0] ? (
          <div className="gp-inline">
            <span className="grow">
              {fill(t.group.paysWhom, {
                from: who(transfers[0].from),
                to: who(transfers[0].to),
              })}{' '}
              <span className="amount">
                {money(transfers[0].amount, transfers[0].currency, locale)}
              </span>
            </span>
            <Link className="btn soft" href={`/settle?group=${groupId}`}>
              {sh.settleUp}
            </Link>
          </div>
        ) : null}

        <SegmentedTabs
          label={t.group.yourGroup}
          value={face}
          onChange={setFace}
          tabs={[
            { value: Face.Expenses, label: t.group.tabExpenses, badge: live.length },
            { value: Face.Balances, label: t.group.tabBalances },
            { value: Face.Activity, label: t.group.tabActivity },
          ]}
          links={[
            { href: `/g/${groupId}/members`, label: t.members.title },
            { href: `/g/${groupId}/insights`, label: t.insights.title },
          ]}
          trailing={<OverflowMenu label={sh.moreLabel} items={overflow} />}
        />

        {face === Face.Expenses && household ? (
          <AskSpending month={localIsoDate().slice(0, 7)} currency={currency} space={groupId} />
        ) : null}

        {face === Face.Expenses ? (
          <section
            className="panel"
            role="tabpanel"
            id={`panel-${Face.Expenses}`}
            aria-labelledby={`tab-${Face.Expenses}`}
          >
            <div
              className="people"
              role="group"
              aria-label={t.parityPages.filterLabel}
              style={{ marginBottom: 10 }}
            >
              {(['all', 'mine', 'others'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className="chip"
                  aria-pressed={rowFilter === value}
                  onClick={() => setRowFilter(value)}
                >
                  {value === 'all'
                    ? t.parityPages.filterAll
                    : value === 'mine'
                      ? t.parityPages.filterMine
                      : t.parityPages.filterOthers}
                </button>
              ))}
            </div>
            {months.length === 0 ? (
              <EmptyState Icon={Receipt} title={t.group.noneYet} body={t.group.noneYetBody} />
            ) : (
              months.map((month) => (
                <div key={month.key}>
                  {month.date ? (
                    <h3 className="month-head">{monthLabel(monthFormats, month.date)}</h3>
                  ) : null}
                  <div className="list">
                    {month.rows.map((expense) => (
                      // Keyed by id so an added or deleted row enters and leaves
                      // (classes in globals.css); no effect where unsupported.
                      <ViewTransition
                        key={expense.id}
                        default="none"
                        enter="row-enter"
                        exit="row-exit"
                        update="row-move"
                      >
                        <ExpenseRow
                          expense={expense}
                          groupId={groupId}
                          myMemberId={myMemberId}
                          dayFormat={dayFormat}
                          onDelete={removeRow}
                        />
                      </ViewTransition>
                    ))}
                  </div>
                </div>
              ))
            )}
          </section>
        ) : null}

        {face === Face.Balances ? (
          <div
            role="tabpanel"
            id={`panel-${Face.Balances}`}
            aria-labelledby={`tab-${Face.Balances}`}
          >
            <section className="panel">
              <div className="panel-head">
                <h2>{t.group.whereEveryoneStands}</h2>
              </div>
              {familiesOn && hasFamilies(group.units) ? (
                <div className="people" style={{ marginBottom: 10 }}>
                  {[false, true].map((value) => (
                    <button
                      key={String(value)}
                      type="button"
                      className="chip"
                      aria-pressed={byPerson === value}
                      onClick={() => setByPerson(value)}
                    >
                      {value ? t.families.lensPeople : t.families.lensFamilies}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="list">
                {/* Somebody who left but still owes or is owed stays on the list. */}
                {(() => {
                  const net = (id: string) => ledger.balances.get(id) ?? 0n;
                  const figure = (value: bigint) => (
                    <span className={`amount ${value > 0n ? 'pos' : value < 0n ? 'neg' : 'zero'}`}>
                      {value === 0n
                        ? t.group.settledUp
                        : `${value > 0n ? '+' : '−'}${money(value < 0n ? -value : value, currency, locale)}`}
                    </span>
                  );
                  const personRow = (member: Member, indented: boolean) => (
                    <div
                      key={member.id}
                      className="item"
                      style={{ cursor: 'default', paddingInlineStart: indented ? 28 : undefined }}
                    >
                      <span className="grow">
                        <span className="title">
                          {memberLabel(member, profileId, t.add.you, t.group.memberLeft)}
                        </span>
                      </span>
                      {figure(net(member.id))}
                    </div>
                  );
                  const shown = everyone.filter((m) => !m.left_at || net(m.id) !== 0n);
                  if (!familyLens) return shown.map((member) => personRow(member, false));
                  return familyBalanceItems(group.units, shown, ledger.balances).map((item) => {
                    if (item.kind === 'person') return personRow(item.member, false);
                    const open = openFamilies.has(item.id);
                    return (
                      <div key={item.id}>
                        <button
                          type="button"
                          className="item"
                          aria-expanded={open}
                          onClick={() =>
                            setOpenFamilies((current) => {
                              const next = new Set(current);
                              if (!next.delete(item.id)) next.add(item.id);
                              return next;
                            })
                          }
                        >
                          <span className="tile-emoji" aria-hidden>
                            {familyEmoji(item.members.length)}
                          </span>
                          <span className="grow">
                            <span className="title">{item.name}</span>
                            <span className="meta">
                              {plural(locale, item.members.length, t.group.peopleCount)}
                            </span>
                          </span>
                          {figure(item.balance)}
                        </button>
                        {open ? item.members.map((member) => personRow(member, true)) : null}
                      </div>
                    );
                  });
                })()}
              </div>
            </section>

            {transfers.length > 0 ? (
              <section className="panel">
                <div className="panel-head">
                  <h2>{t.group.whoPaysWhom}</h2>
                  <PlanShare
                    title={t.group.whoPaysWhom}
                    lines={transfers.map((transfer) => ({
                      text: fill(t.group.paysWhom, {
                        from: who(transfer.from),
                        to: who(transfer.to),
                      }),
                      amount: money(transfer.amount, transfer.currency, locale),
                    }))}
                  />
                </div>
                {/* Split into the payments that touch the reader and everybody
                    else's, and said as a sentence rather than as two names with
                    an arrow between them. `simplifyItems` decides both, shared
                    with the phone so the two screens cannot order the same
                    ledger differently. */}
                <div className="list">
                  {simplifyItems(transfers, myMember?.id ?? null).map((item) =>
                    item.kind === 'heading' ? (
                      <h3 key={item.key} className="row-heading">
                        {item.section === 'yours' ? t.group.yourPayments : t.group.otherPayments}
                      </h3>
                    ) : (
                      <div key={item.key} className="item" style={{ cursor: 'default' }}>
                        <span className="grow">
                          <span className="title sentence">
                            {item.side === SimplifySide.YouPay
                              ? fill(t.group.youPayName, {
                                  name: who(item.transfer.to),
                                })
                              : item.side === SimplifySide.YouReceive
                                ? fill(t.group.namePaysYou, {
                                    name: who(item.transfer.from),
                                  })
                                : fill(t.group.paysWhom, {
                                    from: who(item.transfer.from),
                                    to: who(item.transfer.to),
                                  })}
                          </span>
                        </span>
                        {/* Coloured only when the reader is on the row: money
                            between two other people is not owed to or by them,
                            and painting it would say it was. */}
                        <span
                          className={`amount${
                            item.side === SimplifySide.YouPay
                              ? ' neg'
                              : item.side === SimplifySide.YouReceive
                                ? ' pos'
                                : ''
                          }`}
                        >
                          {money(item.transfer.amount, item.transfer.currency, locale)}
                        </span>
                      </div>
                    ),
                  )}
                </div>
              </section>
            ) : (
              <section className="panel">
                <EmptyState Icon={Scale} title={t.settle.allSettled} />
              </section>
            )}
          </div>
        ) : null}

        {face === Face.Activity ? (
          <section
            className="panel"
            role="tabpanel"
            id={`panel-${Face.Activity}`}
            aria-labelledby={`tab-${Face.Activity}`}
          >
            {activityFailed ? (
              <EmptyState Icon={History} title={t.errors.couldNotLoad} />
            ) : feed === null ? (
              <SkeletonRows rows={6} amount={false} />
            ) : feed.length === 0 ? (
              <EmptyState Icon={History} title={t.activity.empty} />
            ) : (
              <div className="list">
                {feed.map((entry) => {
                  const figure = activityAmount(entry, expenseFigures);
                  const line = (
                    <>
                      <span className="tile-emoji" aria-hidden>
                        <VerbIcon verb={entry.verb} />
                      </span>
                      <span className="grow">
                        <span className="title wrap">
                          {describeActivity(entry, profileId, expenseNames)}
                        </span>
                        {entry.created_at ? (
                          <span className="meta">
                            {instantFormat.format(new Date(entry.created_at))}
                          </span>
                        ) : null}
                      </span>
                      {figure ? (
                        <span className="amount">
                          {money(figure.minor, figure.currency, locale)}
                        </span>
                      ) : null}
                    </>
                  );
                  // A row about an expense opens it, the same rule the
                  // dashboard's feed follows. The rest are not destinations.
                  return entry.object_type === 'expense' && entry.object_id ? (
                    <Link
                      key={entry.id}
                      className="item"
                      href={`/g/${groupId}/expense/${entry.object_id}`}
                    >
                      {line}
                    </Link>
                  ) : (
                    <div key={entry.id} className="item" style={{ cursor: 'default' }}>
                      {line}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : null}
      </div>

      {/* The group's side panel: where the money stands and who to pay, not a
          second copy of the header. */}
      <aside className="detail group-panel" aria-label={t.group.whoPaysWhom}>
        <section className="gp-section">
          <h2 className="gp-head">{sh.whoPays}</h2>
          {transfers.length === 0 ? (
            <p className="muted gp-square">{sh.allSquare}</p>
          ) : (
            <ul className="gp-list">
              {transfers.slice(0, 4).map((transfer, index) => (
                <li key={index} className="gp-row">
                  <span className="grow">
                    {fill(t.group.paysWhom, { from: who(transfer.from), to: who(transfer.to) })}
                  </span>
                  <span className="amount">
                    {money(transfer.amount, transfer.currency, locale)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {transfers.length > 0 ? (
            <Link className="btn soft gp-settle" href={`/settle?group=${groupId}`}>
              {sh.settleUp}
            </Link>
          ) : null}
        </section>

        <section className="gp-section gp-more">
          <h2 className="gp-head">{sh.members}</h2>
          <ul className="gp-list">
            {members.slice(0, 6).map((member) => {
              const nets = memberNets(ledger.net, member.id, currency);
              const first = nets[0]?.amount ?? 0n;
              return (
                <li key={member.id} className="gp-row">
                  <span className="grow">
                    {memberLabel(member, profileId, t.add.you, t.group.memberLeft)}
                  </span>
                  <span className={`amount ${first > 0n ? 'pos' : first < 0n ? 'neg' : 'zero'}`}>
                    {nets.length === 0
                      ? t.group.settledUp
                      : nets
                          .map(
                            ({ amount, currency: code }) =>
                              `${amount > 0n ? '+' : '−'}${money(amount < 0n ? -amount : amount, code, locale)}`,
                          )
                          .join(' · ')}
                  </span>
                </li>
              );
            })}
          </ul>
          {members.length > 6 ? (
            <Link className="gp-link" href={`/g/${groupId}/members`}>
              {t.members.title}
            </Link>
          ) : null}
        </section>

        <section className="gp-section gp-more">
          <h2 className="gp-head">{sh.quickStats}</h2>
          <div className="detail-field">
            <span className="k">{sh.totalSpent}</span>
            <span className="v">
              {spent.length === 0
                ? money(0n, currency, locale)
                : spent.map((x) => money(x.amount, x.currency, locale)).join(' · ')}
            </span>
          </div>
          <div className="detail-field">
            <span className="k">{sh.expenses}</span>
            <span className="v">{live.length}</span>
          </div>
        </section>
      </aside>
    </div>
  );
}

/**
 * One bill, read from the reader's side.
 *
 * The figure on the right is the reader's own stake, not the bill's total —
 * what they put in beyond their share, or their share of what somebody else put
 * in. The total keeps its place in the subtitle, where it is context rather
 * than the answer. The direction is said in words under the figure, so the
 * row's meaning survives for somebody who cannot tell the two money colours
 * apart.
 */
function ExpenseRow({
  expense,
  groupId,
  myMemberId,
  dayFormat,
  onDelete,
}: {
  expense: Expense;
  groupId: string;
  myMemberId: string | null;
  dayFormat: Intl.DateTimeFormat;
  onDelete: (id: string) => void | Promise<void>;
}) {
  const { t, locale } = useStrings();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [menuOpen]);
  const version = expense.currentVersion;
  if (!version) return null;

  const stake = myStake(version, myMemberId);
  const direction =
    stake === null
      ? t.expense.notInvolved
      : stake > 0n
        ? t.expense.youLent
        : stake < 0n
          ? t.expense.youBorrowed
          : t.group.settledUp;

  const day = dayFormat.format(new Date(version.expense_date));
  const total = money(BigInt(version.amount), version.currency, locale);

  return (
    <div className="item-pair">
      <Link className="item expense-row" href={`/g/${groupId}/expense/${expense.id}`}>
        <span className="grow">
          <span className="title">{version.description}</span>
          <span className="meta">
            {total}
            {version.reimbursable ? ` · ${t.expense.workBadge}` : ''}
          </span>
        </span>
        <span className="row-right">
          {stake !== null && stake !== 0n ? (
            <span className={`amount ${stake > 0n ? 'pos' : 'neg'}`}>
              {money(stake < 0n ? -stake : stake, version.currency, locale)}
            </span>
          ) : null}
          <span className="row-meta">
            {direction} · {day}
          </span>
        </span>
      </Link>
      <span ref={wrap} style={{ position: 'relative' }}>
        <button
          ref={trigger}
          type="button"
          className="icon-btn"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={fill(t.parityPages.rowMenu, { name: version.description })}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <MoreVertical size={18} aria-hidden />
        </button>
        {menuOpen ? (
          <div role="menu" className="acct-menu">
            <button
              type="button"
              role="menuitem"
              className="acct-item"
              autoFocus
              onClick={() => router.push(`/g/${groupId}/add?from=${expense.id}`)}
            >
              {t.parityPages.duplicate}
            </button>
            <button
              type="button"
              role="menuitem"
              className="acct-item"
              onClick={() => {
                setMenuOpen(false);
                void onDelete(expense.id);
              }}
            >
              {t.expense.delete}
            </button>
          </div>
        ) : null}
      </span>
    </div>
  );
}

/** A member who has left is still on old expenses; the transfer still names them. */
