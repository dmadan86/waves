import { format, money, type CurrencyCode } from '@waves/core';

import Link from 'next/link';

import { Icon } from '@/components/icons';
import { Badge, Card, Empty, Lede, PageHeader, Stat, TableScroll } from '@/components/ui';
import { countryLabel } from '@/lib/country';
import { userHistory, userNotif, userUsage, userVoice, type UserHistoryCost } from '@/lib/data';
import { devicesLine } from '@/lib/notifUsage';

export const dynamic = 'force-dynamic';

const PERIODS = [7, 30, 90] as const;
const DEFAULT_PERIOD = 30;
/** The migration that adds waves_admin_user_history. */
const MIGRATION = '20270330090000_admin_cost_by_person';
const USAGE_MIGRATION = '20270401090000_usage_events';

const num = (value: number | string) => Number(value).toLocaleString('en-IN');

/** Minor units through the ledger's own formatter, so the console cannot disagree with the app. */
function amount(minor: string, currency: string): string {
  try {
    return format(money(BigInt(minor), currency as CurrencyCode));
  } catch {
    return `${minor} ${currency}`;
  }
}

/** '— ' when nothing, else one amount per currency (never added across currencies). */
const costs = (list: UserHistoryCost[]) =>
  list.length === 0 ? '—' : list.map((c) => amount(c.cost_minor, c.currency)).join(' + ');

function dateOnly(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default async function PersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ days?: string }>;
}) {
  const { id } = await params;
  const asked = Number((await searchParams).days);
  const days = (PERIODS as readonly number[]).includes(asked) ? asked : DEFAULT_PERIOD;
  const [history, usage, voice, notif] = await Promise.all([
    userHistory(id, days),
    userUsage(id, days),
    userVoice(id, days),
    userNotif(id, days),
  ]);
  const person = history?.person ?? null;

  if (!person) {
    return (
      <main className="page">
        <PageHeader eyebrow="People" title="Person" />
        <Card>
          <Empty title="No such person" migration={MIGRATION}>
            No profile with this id, or the history could not be read.
          </Empty>
        </Card>
      </main>
    );
  }

  const rows = history?.days ?? [];
  const sum = (pick: (d: (typeof rows)[number]) => number) =>
    rows.reduce((total, d) => total + Number(pick(d)), 0);
  // Per currency, exact: BigInt over minor-unit strings, never floats.
  const totals = new Map<string, bigint>();
  for (const d of rows) {
    for (const c of [...d.scan_costs, ...d.ask_costs]) {
      totals.set(c.currency, (totals.get(c.currency) ?? 0n) + BigInt(c.cost_minor));
    }
  }
  const totalCost = costs(
    [...totals].map(([currency, minor]) => ({ currency, cost_minor: minor.toString() })),
  );
  const name = person.display_name || person.email || 'No name';

  return (
    <main className="page">
      <PageHeader eyebrow="People" title={name} />
      <Lede>
        {person.email ? `${person.email} · ` : ''}
        {countryLabel(person.country_code) ?? 'Country unknown'}
        {person.signed_up_at ? ` · signed up ${dateOnly(person.signed_up_at)}` : ''}{' '}
        {person.is_test ? <Badge>test account</Badge> : null}
      </Lede>

      <nav className="tabs" aria-label="Period">
        {PERIODS.map((p) => (
          <Link
            key={p}
            href={p === DEFAULT_PERIOD ? `/people/${id}` : `/people/${id}?days=${p}`}
            aria-current={p === days ? 'page' : undefined}
          >
            Last {p} days
          </Link>
        ))}
      </nav>

      <div className="cols-3">
        <Stat
          label="Sign-ins"
          value={num(sum((d) => d.sign_ins))}
          sub={`last ${days} days`}
          icon={Icon.users}
        />
        <Stat
          label="Receipt scans"
          value={num(sum((d) => d.scans))}
          sub={`${num(sum((d) => d.asks))} Ask questions`}
          icon={Icon.plus}
        />
        <Stat label="AI cost" value={totalCost} sub="scans and Ask" icon={Icon.calendar} />
      </div>

      {voice ? (
        <p className="muted">
          <strong>Voice:</strong> {num(voice.clips)} {voice.clips === 1 ? 'clip' : 'clips'},{' '}
          {num(voice.voice_expenses)} voice {voice.voice_expenses === 1 ? 'expense' : 'expenses'},{' '}
          {num(voice.fixes)} {voice.fixes === 1 ? 'fix' : 'fixes'} in the last {days} days
          {voice.last_at ? ` · last used ${dateOnly(voice.last_at)}` : ' · never used'}.{' '}
          <Link href="/voice-usage">Voice usage →</Link>
        </p>
      ) : null}

      {notif ? (
        <p className="muted">
          <strong>Notifications:</strong> {devicesLine(notif.devices)} · {num(notif.delivered)} of{' '}
          {num(notif.created)} pushes delivered in the last {days} days
          {notif.no_token > 0 ? `, ${num(notif.no_token)} not sent for lack of a token` : ''}
          {notif.failed_with_token > 0 ? `, ${num(notif.failed_with_token)} failed` : ''}
          {notif.last_delivered_at
            ? ` · last delivered ${dateOnly(notif.last_delivered_at)}`
            : ' · none ever delivered'}
          . <Link href="/notifications">Notifications →</Link>
        </p>
      ) : null}

      <h2 className="section">Usage</h2>
      <div className="cols-2">
        <Card bare title="Top screens" eyebrow={`Last ${days} days`}>
          {!usage || usage.screens.length === 0 ? (
            <Empty title="No screen views" migration={USAGE_MIGRATION}>
              Nothing from this person yet. Older app versions send none.
            </Empty>
          ) : (
            <TableScroll>
              <table>
                <caption className="sr-only">Screens {name} opened</caption>
                <thead>
                  <tr>
                    <th scope="col">Screen</th>
                    <th scope="col" className="n">
                      Views
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {usage.screens.map((r) => (
                    <tr key={r.screen}>
                      <th scope="row">
                        <code>{r.screen}</code>
                      </th>
                      <td className="n">{num(r.views)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}
        </Card>
        <Card bare title="Top features" eyebrow={`Last ${days} days`}>
          {!usage || usage.features.length === 0 ? (
            <Empty title="No feature use" migration={USAGE_MIGRATION}>
              Nothing from this person yet.
            </Empty>
          ) : (
            <TableScroll>
              <table>
                <caption className="sr-only">Features {name} used</caption>
                <thead>
                  <tr>
                    <th scope="col">Feature</th>
                    <th scope="col" className="n">
                      Uses
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {usage.features.map((r) => (
                    <tr key={r.what}>
                      <th scope="row">{r.what.replace(/_/g, ' ')}</th>
                      <td className="n">{num(r.uses)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}
        </Card>
      </div>

      <h2 className="section">Day by day</h2>
      <Card
        bare
        title={`${num(rows.length)} active ${rows.length === 1 ? 'day' : 'days'}`}
        eyebrow={`Last ${days} days`}
      >
        {rows.length === 0 ? (
          <Empty title="No activity" migration={MIGRATION}>
            Nothing from this person in the last {days} days. Days are UTC.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">Activity per day for {name}</caption>
              <thead>
                <tr>
                  <th scope="col">Day (UTC)</th>
                  <th scope="col" className="n">
                    Sign-ins
                  </th>
                  <th scope="col" className="n">
                    Scans
                  </th>
                  <th scope="col" className="n">
                    Scan cost
                  </th>
                  <th scope="col" className="n">
                    Ask
                  </th>
                  <th scope="col" className="n">
                    Ask cost
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.day}>
                    <th scope="row" style={{ fontWeight: 600 }}>
                      {dateOnly(d.day)}
                    </th>
                    <td className="n">{num(d.sign_ins)}</td>
                    <td className="n">{num(d.scans)}</td>
                    <td className="n">{costs(d.scan_costs)}</td>
                    <td className="n">{num(d.asks)}</td>
                    <td className="n">{costs(d.ask_costs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>
    </main>
  );
}
