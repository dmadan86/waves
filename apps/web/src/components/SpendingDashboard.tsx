'use client';

/**
 * Spending: the Personal ledger as one dashboard.
 *
 * Every figure is read from the person's own ledger (the sync mirror, same as
 * the Me page) or from the server's people balances. Nothing is estimated: a
 * card whose input the web does not have (a forecast, a budget) says so
 * instead of showing a number. Currencies are never added together: the page
 * speaks the ledger's main currency and says when others were left out.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Wallet } from 'lucide-react';

import type { PersonBalanceRow } from '@waves/api-client';
import type { CurrencyCode } from '@waves/core';

import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SegmentedTabs } from '@/components/SegmentedTabs';
import {
  AllocationFlow,
  DayBars,
  Heatmap,
  LineCompareChart,
  Sparkline,
} from '@/components/SpendingDashboardCharts';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { ledgerTxns, mainCurrency } from '@/lib/me';
import { money, signedMoney } from '@/lib/money';
import {
  alignedSeries,
  allocation,
  biggestSpendOn,
  compare,
  incomeIn,
  lastSevenDays,
  noSpendDays,
  periodRange,
  previousRange,
  spentIn,
  type Period,
} from '@/lib/spendingDashboard';
import { useSync } from '@/lib/sync';
import { waves } from '@/lib/waves';

const grid = (min: number) =>
  ({
    display: 'grid',
    gap: 12,
    gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}px), 1fr))`,
    marginBottom: 12,
  }) as const;
const card = { margin: 0 } as const;
const TINTS = ['#1E6BDB', '#5b8def', '#8fb1f5', '#bfd3f8', '#7aa7ea', '#a9c3f2'];

const localToday = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function SpendingDashboard({ profileId }: { profileId: string }) {
  const { t, locale } = useStrings();
  const s = t.me.spending;
  const { mirror, hydrated, error: syncError } = useSync();
  const [today] = useState(localToday);
  const [period, setPeriod] = useState<Period>('month');
  const [active, setActive] = useState<number | null>(null);
  const [people, setPeople] = useState<PersonBalanceRow[] | null>(null);
  const [peopleFailed, setPeopleFailed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    waves
      .peopleBalances()
      .then((rows) => live && setPeople(rows))
      .catch((caught) => {
        if (live)
          setPeopleFailed(
            friendlyError(caught, 'web.spending.people', {
              fallback: s.loadFailed,
              offline: t.errors.offline,
            }),
          );
      });
    return () => {
      live = false;
    };
  }, [s.loadFailed, t.errors.offline]);

  const txns = useMemo(() => ledgerTxns(mirror, profileId), [mirror, profileId]);
  const currency = mainCurrency(txns) as CurrencyCode;
  const fmt = (minor: bigint) => money(minor, currency, locale);
  const label = (category: string | null) =>
    category === null
      ? t.me.uncategorised
      : category === 'other'
        ? s.allocOther
        : ((t.categories as Record<string, string>)[category] ?? category);
  const dayName = (date: string, width: 'short' | 'long' = 'short') =>
    new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' }).format(
      new Date(`${date}T00:00:00Z`),
    );
  const dayLabel = (date: string) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${date}T00:00:00Z`),
    );

  const range = periodRange(today, period);
  const before = previousRange(range);
  // Entries dated later in the period are not spent yet; the chart stops at today too.
  const spent = spentIn(txns, { ...range, end: today < range.end ? today : range.end }, currency);
  const prevSpent = spentIn(txns, before, currency);
  const income = incomeIn(txns, range, currency);
  const vs = compare(spent, prevSpent);
  const series = alignedSeries(txns, today, period, currency);
  const alloc = allocation(txns, range, currency);
  const week = lastSevenDays(txns, today, currency);
  const heat = noSpendDays(txns, today, currency);

  const owedRows = (people ?? []).filter((p) => p.currency === currency && BigInt(p.net) !== 0n);
  const owed = owedRows.reduce((sum, p) => (BigInt(p.net) > 0n ? sum + BigInt(p.net) : sum), 0n);
  const owedCount = owedRows.filter((p) => BigInt(p.net) > 0n).length;
  const otherCurrencies = (people ?? []).some(
    (p) => p.currency !== currency && BigInt(p.net) !== 0n,
  );

  const header = (
    <PageHeader
      title={s.title}
      sub={s.sub}
      actions={
        <SegmentedTabs<Period>
          label={s.periods}
          value={period}
          onChange={(next) => {
            setPeriod(next);
            setActive(null);
          }}
          tabs={[
            { value: 'month', label: s.month },
            { value: 'quarter', label: s.quarter },
            { value: 'year', label: s.year },
          ]}
        />
      }
    />
  );

  if (!hydrated)
    return (
      <div>
        {header}
        <p className="muted" role="status">
          {t.me.loading}
        </p>
        {syncError ? (
          <p role="alert" className="error">
            {t.errors.couldNotLoad}
          </p>
        ) : null}
      </div>
    );
  if (txns.length === 0)
    return (
      <div>
        {header}
        <EmptyState
          Icon={Wallet}
          title={t.me.emptyTitle}
          body={t.me.emptyBody}
          action={{ label: t.me.importStatement, href: '/me/import' }}
        />
      </div>
    );

  const spark = series.current.map((p) => Number(p.total));
  const points = (list: typeof series.current) =>
    list.map((p, i) => ({
      x: list.length > 1 ? (i / Math.max(range.days - 1, before.days - 1)) * 640 : 0,
      y: Number(p.total),
    }));
  const yMax = Number(series.max);
  const step = Math.max(1, Math.round(range.days / 5));
  const xLabels = Array.from({ length: Math.ceil(range.days / step) }, (_, i) => i * step).map(
    (day) => ({
      x: (day / Math.max(range.days - 1, before.days - 1)) * 640,
      label: dayLabel(shiftDate(range.start, day)),
    }),
  );
  const yLabels = [0, 1, 2, 3].map((i) => ({
    y: (i / 3) * 196,
    label: fmt(BigInt(Math.round((yMax * i) / 3))),
  }));
  const activePoint = active === null ? null : series.current[active];
  const big = activePoint ? biggestSpendOn(txns, activePoint.date, currency) : null;
  const sameDay = series.previous[Math.min(series.current.length - 1, series.previous.length - 1)];
  const weekMax = week.reduce((m, d) => (d.spent > m ? d.spent : m), 0n);

  return (
    <div>
      {header}
      {syncError ? (
        <p role="alert" className="error">
          {t.errors.couldNotLoad}
        </p>
      ) : null}
      {otherCurrencies ? <p className="meta">{s.mixed}</p> : null}

      <div style={grid(200)}>
        <section className="panel" style={card} aria-label={s.spent}>
          <span className="meta">{s.spent}</span>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end' }}>
            <strong style={{ fontSize: 26 }} data-testid="spending-spent">
              {fmt(spent)}
            </strong>
            <Sparkline points={spark} />
          </div>
          <div className="meta">
            {vs.direction === 'none'
              ? s.noCompare
              : vs.direction === 'same'
                ? s.same
                : fill(vs.direction === 'down' ? s.under : s.over, {
                    amount: fmt(vs.delta < 0n ? -vs.delta : vs.delta),
                  })}
          </div>
          <div className="meta">
            {income > 0n ? fill(s.spentOfIncome, { amount: fmt(income) }) : s.spentNoIncome}
          </div>
        </section>
        <section className="panel" style={card} aria-label={s.left}>
          <span className="meta">{s.left}</span>
          <strong style={{ display: 'block', fontSize: 26 }}>
            {income > 0n ? signedMoney(income - spent, currency, locale) : '—'}
          </strong>
          <div className="meta">{income > 0n ? s.leftHint : s.leftNone}</div>
        </section>
        <section className="panel" style={card} aria-label={s.owed}>
          <span className="meta">{s.owed}</span>
          <strong style={{ display: 'block', fontSize: 26 }}>
            {people === null ? '…' : fmt(owed)}
          </strong>
          <div className="meta">
            {peopleFailed ??
              (people !== null && owedCount === 0
                ? s.owedNone
                : fill(s.owedPeople, { n: owedCount }))}
          </div>
        </section>
        <section className="panel" style={card} aria-label={s.saved}>
          <span className="meta">{s.saved}</span>
          <strong style={{ display: 'block', fontSize: 26 }}>
            {income > 0n ? fmt(alloc.saved) : '—'}
          </strong>
          <div className="meta">
            {alloc.savedPercent === null
              ? s.savedNone
              : fill(s.savedPercent, { percent: alloc.savedPercent })}
          </div>
        </section>
      </div>

      <div
        style={{
          ...grid(360),
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))',
        }}
      >
        <section className="panel" style={card}>
          <div className="panel-head">
            <h2>{s.chart}</h2>
            <span className="meta">
              {s.chartNow} · {s.chartBefore}
            </span>
          </div>
          <LineCompareChart
            title={s.chart}
            description={fill(s.chartDesc, {
              current: fmt(spent),
              previous: fmt(sameDay?.total ?? 0n),
            })}
            current={points(series.current)}
            previous={points(series.previous)}
            yMax={yMax}
            xLabels={xLabels}
            yLabels={yLabels}
            currentName={s.chartNow}
            previousName={s.chartBefore}
            activeIndex={active ?? undefined}
            onActiveChange={setActive}
            tooltip={
              activePoint ? (
                <div className="meta">
                  <strong>
                    {dayName(activePoint.date, 'long')} · {dayLabel(activePoint.date)}
                  </strong>
                  <div>{fmt(activePoint.total)}</div>
                  {big ? (
                    <div>
                      {s.biggest}: {big.note ?? label(big.category)} · {fmt(big.amount)}
                    </div>
                  ) : null}
                </div>
              ) : null
            }
          />
        </section>

        <section className="panel" style={card}>
          <div className="panel-head">
            <h2>{s.allocTitle}</h2>
            <span className="meta">
              {alloc.income > 0n ? fill(s.allocSub, { amount: fmt(alloc.income) }) : ''}
            </span>
          </div>
          {alloc.income === 0n ? (
            <p className="muted">{s.allocNone}</p>
          ) : (
            <>
              <AllocationFlow
                ariaLabel={s.allocTitle}
                sourceLabel={fill(s.allocSub, { amount: fmt(alloc.income) })}
                parts={[
                  ...alloc.parts.map((p, i) => ({
                    key: p.category ?? 'none',
                    label: label(p.category),
                    formatted: fmt(p.amount),
                    value: Number(p.amount),
                    color: TINTS[i % TINTS.length] ?? '#1E6BDB',
                  })),
                  ...(alloc.saved > 0n
                    ? [
                        {
                          key: 'saved',
                          label: s.allocSaved,
                          formatted: fmt(alloc.saved),
                          value: Number(alloc.saved),
                          color: '#1c7a4a',
                        },
                      ]
                    : []),
                ]}
              />
              {alloc.overspent > 0n ? (
                <p role="alert" className="error">
                  {fill(s.allocOver, { amount: fmt(alloc.overspent) })}
                </p>
              ) : null}
            </>
          )}
        </section>
      </div>

      <div style={grid(300)}>
        <section className="panel" style={card}>
          <div className="panel-head">
            <h2>{s.weekTitle}</h2>
            <span className="meta">{s.weekSub}</span>
          </div>
          <DayBars
            ariaLabel={s.weekTitle}
            days={week.map((d) => ({
              key: d.date,
              label: dayName(d.date),
              formatted: fmt(d.spent),
              value: Number(d.spent),
              highlight: d.spent > 0n && d.spent === weekMax,
            }))}
          />
        </section>

        <section className="panel" style={card}>
          <div className="panel-head">
            <h2>{s.daysTitle}</h2>
            <span className="meta">{fill(s.daysSub, { n: heat.noSpend })}</span>
          </div>
          <Heatmap
            ariaLabel={`${s.daysTitle}: ${s.daysDesc} ${fill(s.daysSub, { n: heat.noSpend })}`}
            cells={heat.cells.map((c) => ({
              key: c.date,
              level: c.level,
              label: `${dayLabel(c.date)}: ${fmt(c.spent)}`,
            }))}
          />
          <div className="meta">
            {s.less} → {s.more}
          </div>
        </section>

        <section className="panel" style={card}>
          <div className="panel-head">
            <h2>{s.peopleTitle}</h2>
            <Link className="link" href="/settle">
              {s.settle}
            </Link>
          </div>
          {peopleFailed ? (
            <p role="alert" className="error">
              {peopleFailed}
            </p>
          ) : null}
          {people !== null && owedRows.length === 0 ? (
            <p className="muted">{s.peopleNone}</p>
          ) : null}
          <ul className="list">
            {owedRows.slice(0, 5).map((p) => (
              <li key={p.person_key} className="row">
                <span className="grow">
                  {p.display_name}
                  <span className="meta"> {BigInt(p.net) > 0n ? s.owesYou : s.youOwe}</span>
                </span>
                <strong>{signedMoney(BigInt(p.net), p.currency, locale)}</strong>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function shiftDate(date: string, days: number): string {
  const [y = 1970, m = 1, d = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
