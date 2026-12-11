import Link from 'next/link';

import { NotifTrend } from '@/components/charts/NotifTrend';
import { ShareBar } from '@/components/ShareBar';
import { showTest, TestSwitch } from '@/components/TestSwitch';
import { Card, Empty, Lede, PageHeader, TableScroll, Tile } from '@/components/ui';
import {
  notifByKind,
  notifDaily,
  notifDevices,
  notifSummary,
  type NotifDeviceRow,
} from '@/lib/data';
import { barPct, deviceLabel, notifTrendPoints, PLATFORM_LABEL } from '@/lib/notifUsage';
import { n, pctLabel, rate, wordLabel } from '@/lib/voiceUsage';

export const dynamic = 'force-dynamic';

const PERIODS = [7, 30, 90] as const;
/** The migration that adds the waves_admin_notif_* functions. */
const MIGRATION = '20270404090000_admin_notifications_usage';

const num = (v: number | string) => n(v).toLocaleString('en-IN');

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; test?: string }>;
}) {
  const sp = await searchParams;
  const asked = Number(sp.days);
  const days = (PERIODS as readonly number[]).includes(asked) ? asked : 30;
  const show = showTest(sp.test);
  const [summary, daily, kinds, platforms, models, versions] = await Promise.all([
    notifSummary(days, show),
    notifDaily(days, show),
    notifByKind(days, show),
    notifDevices('platform', show),
    notifDevices('model', show),
    notifDevices('app_version', show),
  ]);
  const created = n(summary?.created);
  const points = notifTrendPoints(daily);
  const liveTokens = platforms.reduce((sum, r) => sum + n(r.devices), 0);
  const query = (p: number) => `/notifications?days=${p}${show ? '&test=show' : ''}`;
  const period = `Last ${days} days`;

  return (
    <main className="page">
      <PageHeader
        eyebrow="Growth"
        title="Notifications"
        actions={<TestSwitch path="/notifications" show={show} query={{ days: String(days) }} />}
      />
      <Lede>
        Who has notifications on, on which phones, and what happened to each push. Delivered means
        Expo accepted it, the furthest the server can see. No token means the person had no phone
        with notifications on when it was sent, so nothing was tried; it is read from the row, not
        guessed. Read rates are not shown: nothing records a read any more.
      </Lede>

      <nav className="tabs" aria-label="Period">
        {PERIODS.map((p) => (
          <Link key={p} href={query(p)} aria-current={p === days ? 'page' : undefined}>
            Last {p} days
          </Link>
        ))}
      </nav>

      <div className="autofit">
        <Tile
          label="Notifications on"
          value={num(summary?.people_on ?? 0)}
          sub={`${pctLabel(rate(summary?.active_people_on ?? 0, summary?.active_people ?? 0))} of ${num(summary?.active_people ?? 0)} people active ${period.toLowerCase()}`}
        />
        <Tile label="Notifications created" value={num(created)} sub={period.toLowerCase()} />
        <Tile
          label="Pushes delivered"
          value={num(summary?.delivered ?? 0)}
          sub={`${pctLabel(rate(summary?.delivered ?? 0, created))} of created`}
        />
        <Tile
          label="Failed with a token"
          value={num(summary?.failed_with_token ?? 0)}
          sub="real failures: Expo refused or was unreachable"
        />
        <Tile
          label="Not sent: no token"
          value={num(summary?.no_token ?? 0)}
          sub="notifications off, or no phone"
        />
        <Tile
          label="Emails sent as fallback"
          value={num(summary?.emails_sent ?? 0)}
          sub={`${num(summary?.suppressed ?? 0)} pushes switched off, ${num(summary?.not_sent ?? 0)} not sent yet or too old`}
        />
      </div>

      <h2 className="section">Day by day</h2>
      <Card
        title="Delivered, failed and no token"
        eyebrow={`${period}, UTC days`}
        note="A real failure is retried up to 3 times; one still waiting for a retry counts as failed until it goes."
      >
        {created === 0 ? (
          <Empty title="No notifications yet" migration={MIGRATION}>
            Nothing created in the last {days} days.
          </Empty>
        ) : (
          <NotifTrend points={points} />
        )}
      </Card>

      <h2 className="section">By kind</h2>
      <Card bare title={`${num(created)} notifications`} eyebrow={period}>
        {kinds.length === 0 ? (
          <Empty title="No notifications yet" migration={MIGRATION}>
            Nothing created in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">Notifications by kind</caption>
              <thead>
                <tr>
                  <th scope="col">Kind</th>
                  <th scope="col" className="n">
                    Created
                  </th>
                  <th scope="col" className="n">
                    People
                  </th>
                  <th scope="col" className="n">
                    Delivered
                  </th>
                  <th scope="col" className="n">
                    Failed with token
                  </th>
                  <th scope="col" className="n">
                    No token
                  </th>
                  <th scope="col" className="n">
                    Emails
                  </th>
                  <th scope="col">Delivered share</th>
                </tr>
              </thead>
              <tbody>
                {kinds.map((k) => (
                  <tr key={k.kind}>
                    <th scope="row" style={{ fontWeight: 600 }}>
                      {wordLabel(k.kind)}
                    </th>
                    <td className="n">{num(k.created)}</td>
                    <td className="n">{num(k.people)}</td>
                    <td className="n">{num(k.delivered)}</td>
                    <td className="n">{num(k.failed_with_token)}</td>
                    <td className="n">{num(k.no_token)}</td>
                    <td className="n">{num(k.emails_sent)}</td>
                    <td>
                      <ShareBar pct={barPct(k.delivered, k.created)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>

      <h2 className="section">Devices</h2>
      <p className="muted">
        Phones with a live push token right now, whatever the period. Device names are cut to the
        model, so an owner&apos;s name never shows.
      </p>
      <div className="cols-2">
        <Devices
          title="Platform"
          rows={platforms}
          total={liveTokens}
          eyebrow={`${num(liveTokens)} live tokens`}
          label={(v) => PLATFORM_LABEL[v] ?? v}
        />
        <Devices
          title="Device model"
          rows={models}
          total={liveTokens}
          eyebrow="Top 15"
          label={deviceLabel}
        />
        <Devices
          title="App version"
          rows={versions}
          total={versions.reduce((sum, r) => sum + n(r.devices), 0)}
          eyebrow="Top 15, signed-in devices of people with notifications on"
          label={(v) => v}
          code
        />
      </div>
    </main>
  );
}

function Devices({
  title,
  rows,
  total,
  eyebrow,
  label,
  code,
}: {
  title: string;
  rows: NotifDeviceRow[];
  total: number;
  eyebrow: string;
  label: (value: string) => string;
  code?: boolean;
}) {
  return (
    <Card bare title={title} eyebrow={eyebrow}>
      {rows.length === 0 ? (
        <Empty title="No live tokens" migration={MIGRATION}>
          Nobody has notifications on.
        </Empty>
      ) : (
        <TableScroll>
          <table>
            <caption className="sr-only">Live push tokens by {title.toLowerCase()}</caption>
            <thead>
              <tr>
                <th scope="col">{title}</th>
                <th scope="col" className="n">
                  Devices
                </th>
                <th scope="col" className="n">
                  People
                </th>
                <th scope="col">Share</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.value}>
                  <th scope="row">{code ? <code>{label(r.value)}</code> : label(r.value)}</th>
                  <td className="n">{num(r.devices)}</td>
                  <td className="n">{num(r.people)}</td>
                  <td>
                    <ShareBar pct={barPct(r.devices, total)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
    </Card>
  );
}
