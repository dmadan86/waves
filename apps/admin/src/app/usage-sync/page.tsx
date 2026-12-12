import Link from 'next/link';

import { LineTrend } from '@/components/charts/LineTrend';
import { PALETTE } from '@/components/charts/palette';
import { ShareBar } from '@/components/ShareBar';
import { showTest, TestSwitch } from '@/components/TestSwitch';
import { Card, Empty, Lede, PageHeader, TableScroll, Tile } from '@/components/ui';
import { usageSync } from '@/lib/data';
import { bytesLabel, delivered, pct, trendDays } from '@/lib/usageSync';

export const dynamic = 'force-dynamic';

const PERIODS = [7, 30, 90] as const;
/** The migration that adds waves_admin_usage_sync. */
const MIGRATION = '20270412090000_admin_usage_sync';
const num = (v: number) => Number(v).toLocaleString('en-IN');
const NA = 'Not available yet';

export default async function UsageSyncPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; test?: string }>;
}) {
  const sp = await searchParams;
  const asked = Number(sp.days);
  const days = (PERIODS as readonly number[]).includes(asked) ? asked : 30;
  const show = showTest(sp.test);
  const d = await usageSync(days, show);
  const query = (p: number) => `/usage-sync?days=${p}${show ? '&test=show' : ''}`;

  return (
    <main className="page">
      <PageHeader
        eyebrow="Growth"
        title="Usage & sync"
        actions={<TestSwitch path="/usage-sync" show={show} query={{ days: String(days) }} />}
      />
      <Lede>
        Counts only, to improve the product. No names, amounts, content or per-person detail is read
        here. Personal and Family data is moving to the phone, so the sync numbers cover what the
        server still sees.
      </Lede>
      <nav className="tabs" aria-label="Period">
        {PERIODS.map((p) => (
          <Link key={p} href={query(p)} aria-current={p === days ? 'page' : undefined}>
            Last {p} days
          </Link>
        ))}
      </nav>
      {!d ? (
        <Empty title="Usage & sync is not set up" migration={MIGRATION}>
          The database function is not deployed yet.
        </Empty>
      ) : (
        <>
          <h2 className="section">Users</h2>
          <div className="autofit">
            <Tile label="Users" value={num(d.users.total)} sub="all time" />
            <Tile label="New, 7 days" value={num(d.users.new_7d)} />
            <Tile label="New, 30 days" value={num(d.users.new_30d)} />
            <Tile label="Active, 7 days" value={num(d.users.active_7d)} />
            <Tile label="Active, 30 days" value={num(d.users.active_30d)} />
          </div>
          <Card title="Sign-ups per day" eyebrow={`Last ${days} days, UTC`}>
            <LineTrend
              points={trendDays(d.users.signups_daily)}
              series={[{ key: 'count', label: 'Sign-ups', color: PALETTE.blue, area: true }]}
              summary={`Sign-ups per day over ${days} days`}
            />
          </Card>
          <div className="cols-2">
            <Counts title="Platform" eyebrow="Devices seen in 30 days" rows={d.users.by_platform} />
            <Counts
              title="App version"
              eyebrow="Top 15, devices seen in 30 days"
              rows={d.users.by_version}
              flag={(r) => (r.below_minimum ? 'below the forced-update minimum' : '')}
            />
          </div>
          <div className="cols-2">
            <Card bare title="Forced-update adoption" eyebrow="People seen in 30 days">
              <Table
                head={['Platform', 'Latest', 'Minimum', 'People', 'Below minimum']}
                rows={d.users.min_version.map((r) => [
                  r.platform,
                  r.latest,
                  r.minimum,
                  num(r.active_people),
                  num(r.people_below_minimum),
                ])}
              />
            </Card>
            <Card bare title="Devices per person" eyebrow="Signed-in devices">
              <Table
                head={['Devices', 'People']}
                rows={d.users.devices_per_user.map((r) => [r.bucket, num(r.people)])}
              />
            </Card>
          </div>

          <h2 className="section">Spaces</h2>
          <div className="autofit">
            <Tile
              label="Groups"
              value={num(d.spaces.created_total.group)}
              sub="created, all time"
            />
            <Tile label="Family" value={num(d.spaces.created_total.family)} sub="incl. couple" />
            <Tile label="Company" value={num(d.spaces.created_total.company)} />
            <Tile label="Active spaces" value={num(d.spaces.active_30d)} sub="synced in 30 days" />
            <Tile label="Personal spaces" value={NA} sub="lives on the phone" />
          </div>
          <Card title="Spaces created per day" eyebrow={`Last ${days} days, UTC`}>
            <LineTrend
              points={trendDays(d.spaces.created_daily)}
              series={[
                { key: 'group', label: 'Group', color: PALETTE.blue },
                { key: 'family', label: 'Family', color: PALETTE.green },
                { key: 'company', label: 'Company', color: PALETTE.amber },
              ]}
              summary={`Spaces created per day over ${days} days`}
            />
          </Card>
          <Card bare title="Members per space" eyebrow="Current members">
            <Table
              head={['Members', 'Spaces']}
              rows={d.spaces.members_distribution.map((r) => [r.bucket, num(r.spaces)])}
            />
          </Card>

          <h2 className="section">Sync</h2>
          <div className="autofit">
            <Tile
              label="Sync pushes"
              value={num(d.sync.pushes_daily.reduce((s, r) => s + r.pushes, 0))}
              sub={`last ${days} days`}
            />
            <Tile label="Pulls" value={NA} sub="not logged by the server" />
            <Tile label="Bytes synced" value={NA} sub="not measured" />
          </div>
          <Card title="Pushes per day" eyebrow={`Last ${days} days, UTC`}>
            <LineTrend
              points={trendDays(d.sync.pushes_daily)}
              series={[
                { key: 'pushes', label: 'Pushes', color: PALETTE.blue, area: true },
                { key: 'people', label: 'People', color: PALETTE.green },
              ]}
              summary={`Sync pushes per day over ${days} days`}
            />
          </Card>
          <Card bare title="Sync errors by code" eyebrow={`Last ${days} days`}>
            <Table
              head={['Code', 'Count']}
              rows={d.sync.refusals.map((r) => [<code key={r.code}>{r.code}</code>, num(r.count)])}
            />
          </Card>

          <h2 className="section">Encrypted relay (mailbox)</h2>
          <div className="autofit">
            <Tile label="Messages sent" value={num(d.mailbox.sent)} sub={`last ${days} days`} />
            <Tile
              label="Delivered"
              value={num(delivered(d.mailbox.sent, d.mailbox.pending))}
              sub={`${pct(delivered(d.mailbox.sent, d.mailbox.pending), d.mailbox.sent)}% of sent`}
            />
            <Tile
              label="Pending"
              value={num(d.mailbox.pending)}
              sub={`${bytesLabel(d.mailbox.pending_bytes)}, oldest ${d.mailbox.oldest_pending_days ?? 0} days`}
            />
            <Tile label="Expired" value={NA} sub="purge is not counted" />
            <Tile label="Delivery time" value={NA} sub="the ack deletes the row" />
            <Tile
              label="Relay devices"
              value={num(d.mailbox.devices_registered)}
              sub={`${num(d.mailbox.people_with_device)} people`}
            />
          </div>
          <Card title="Messages sent per day" eyebrow="Receipts are kept for 30 days">
            <LineTrend
              points={trendDays(d.mailbox.sent_daily)}
              series={[{ key: 'sent', label: 'Sent', color: PALETTE.blue, area: true }]}
              summary="Relay messages sent per day"
            />
          </Card>

          <h2 className="section">Backup</h2>
          <Card>
            <p className="muted">Backup-enabled rate: phone-reported, coming later.</p>
          </Card>
        </>
      )}
    </main>
  );
}

function Counts({
  title,
  eyebrow,
  rows,
  flag,
}: {
  title: string;
  eyebrow: string;
  rows: { value: string; devices: number; people: number; below_minimum?: boolean }[];
  flag?: (r: { below_minimum?: boolean }) => string;
}) {
  const total = rows.reduce((s, r) => s + r.devices, 0);
  return (
    <Card bare title={title} eyebrow={eyebrow}>
      <Table
        head={[title, 'Devices', 'People', 'Share']}
        rows={rows.map((r) => [
          <>
            {r.value} {flag?.(r) ? <small className="muted">{flag(r)}</small> : null}
          </>,
          num(r.devices),
          num(r.people),
          <ShareBar key="s" pct={pct(r.devices, total)} />,
        ])}
      />
    </Card>
  );
}

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  if (rows.length === 0) return <Empty title="Nothing yet" />;
  return (
    <TableScroll>
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={i > 0 ? 'n' : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={j > 0 ? 'n' : undefined}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}
