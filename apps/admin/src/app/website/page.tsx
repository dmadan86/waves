import Link from 'next/link';

import { Bars } from '@/components/Bars';
import { Badge, Card, Empty, Lede, PageHeader, TableScroll, Tile } from '@/components/ui';
import { saveSpeed, webSpeed, webTraffic } from '@/lib/data';
import { delta, gscReport, type GscResult, type GscTop } from '@/lib/gsc';
import { missingToday, runPsi, SITE, STRATEGIES, type SpeedSnapshot } from '@/lib/psi';
import { clickThrough, fillDays, formatPct, share, type Labelled } from '@/lib/webStats';

export const dynamic = 'force-dynamic';
// A cold PageSpeed run takes 10-30 s per strategy.
export const maxDuration = 120;

const VERCEL_ANALYTICS = 'https://vercel.com/dashboard';
const n = (v: number) => v.toLocaleString('en-IN');

const GSC_SETUP = [
  'In Google Cloud, create a service account and a JSON key, and enable the "Google Search Console API". Do not commit the key.',
  'In Search Console > Settings > Users and permissions, add the service account email as a user (Restricted is enough).',
  'On the waves-admin Vercel project set GSC_SA_JSON (the key JSON) and GSC_SITE_URL (for example sc-domain:wavs.co.in), then redeploy.',
];

function ShareTable({ title, rows, total }: { title: string; rows: Labelled[]; total: number }) {
  return (
    <Card title={title}>
      {rows.length === 0 ? (
        <p className="small muted">Nothing counted yet.</p>
      ) : (
        <TableScroll>
          <table>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td className="n">{n(r.views)}</td>
                  <td className="n">{formatPct(share(r.views, total), 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
    </Card>
  );
}

function TopTable({ title, rows }: { title: string; rows: GscTop[] }) {
  return (
    <Card title={title}>
      <TableScroll>
        <table>
          <thead>
            <tr>
              <th scope="col">{title.startsWith('Top q') ? 'Query' : 'Page'}</th>
              <th scope="col" className="n">
                Clicks
              </th>
              <th scope="col" className="n">
                Impr.
              </th>
              <th scope="col" className="n">
                CTR
              </th>
              <th scope="col" className="n">
                Pos.
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td className="n">{n(r.clicks)}</td>
                <td className="n">{n(r.impressions)}</td>
                <td className="n">{formatPct(r.ctr)}</td>
                <td className="n">{r.position.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </Card>
  );
}

const change = (cur: number, prev: number, invert = false) => {
  const d = delta(cur, prev);
  if (d === null) return 'no earlier data';
  const v = invert ? -d : d;
  return `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}% vs previous 28 days`;
};

function Seo({ result }: { result: GscResult }) {
  if (result.status === 'not_connected') {
    return (
      <Card title="Search (Google Search Console)">
        <Badge>Connect Search Console</Badge>
        <ol className="small">
          {GSC_SETUP.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </Card>
    );
  }
  if (result.status === 'error') {
    return (
      <Card title="Search (Google Search Console)">
        <Badge tone="danger">Could not read</Badge>
        <p className="small muted">{result.message}</p>
      </Card>
    );
  }
  const { current: c, previous: p, range, queries, pages } = result.report;
  return (
    <>
      <Card
        title="Search (Google Search Console)"
        eyebrow={`${range.start} to ${range.end}, refreshed every 6 hours`}
      >
        <div className="tiles">
          <Tile label="Clicks" value={n(c.clicks)} sub={change(c.clicks, p.clicks)} />
          <Tile
            label="Impressions"
            value={n(c.impressions)}
            sub={change(c.impressions, p.impressions)}
          />
          <Tile label="CTR" value={formatPct(c.ctr)} sub={`was ${formatPct(p.ctr)}`} />
          <Tile
            label="Avg. position"
            value={c.position ? c.position.toFixed(1) : '-'}
            sub={p.position ? `was ${p.position.toFixed(1)}` : undefined}
          />
        </div>
      </Card>
      <TopTable title="Top queries" rows={queries} />
      <TopTable title="Top pages" rows={pages} />
    </>
  );
}

function Speed({ rows, error }: { rows: SpeedSnapshot[]; error: string | null }) {
  return (
    <Card title="Speed (PageSpeed Insights)" eyebrow={SITE}>
      {error ? <Badge tone="danger">{error}</Badge> : null}
      {STRATEGIES.map((s) => {
        const mine = rows.filter((r) => r.strategy === s);
        const latest = mine.at(-1);
        if (!latest) return null;
        return (
          <div key={s}>
            <div className="tiles">
              <Tile label={`${s} performance`} value={latest.performance ?? '-'} sub={latest.day} />
              <Tile label="Accessibility" value={latest.accessibility ?? '-'} />
              <Tile
                label="LCP"
                value={latest.lcpMs === null ? '-' : `${(latest.lcpMs / 1000).toFixed(1)} s`}
              />
              <Tile label="CLS" value={latest.cls ?? '-'} />
            </div>
            <Bars
              label={`${s} performance score per snapshot`}
              rows={mine.map((r) => ({ day: r.day, value: r.performance ?? 0 }))}
            />
          </div>
        );
      })}
    </Card>
  );
}

export default async function WebsitePage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const days = (await searchParams).days === '90' ? 90 : 30;
  const [traffic, seo, speedRows] = await Promise.all([webTraffic(days), gscReport(), webSpeed()]);

  // Today's PageSpeed snapshot, fetched on the first visit of the day.
  let speed = speedRows;
  let speedError: string | null = null;
  const today = new Date().toISOString().slice(0, 10);
  const todo = missingToday(speedRows, today);
  if (todo.length) {
    const done = await Promise.allSettled(
      todo.map(async (strategy) => {
        const r = await runPsi(strategy);
        await saveSpeed(strategy, r);
        return { day: today, strategy, ...r } as SpeedSnapshot;
      }),
    );
    for (const d of done) {
      if (d.status === 'fulfilled') speed = [...speed, d.value];
      else speedError = d.reason instanceof Error ? d.reason.message : 'PageSpeed failed';
    }
  }

  const ctr = clickThrough(traffic.clicks, traffic.views);
  return (
    <>
      <PageHeader
        eyebrow="Growth"
        title="Website"
        actions={
          <a href={VERCEL_ANALYTICS} target="_blank" rel="noreferrer">
            Vercel Analytics (waves project)
          </a>
        }
      />
      <Lede>
        Views come from a first-party, cookieless counter on wavs.co.in: no IP, cookie or visitor id
        is stored, so these are page views, not unique visitors. Bots are left out.
      </Lede>

      <Card
        title="Traffic"
        eyebrow={`Last ${days} days`}
        actions={
          <Link href={days === 30 ? '/website?days=90' : '/website'}>
            Show {days === 30 ? '90' : '30'} days
          </Link>
        }
      >
        {traffic.views === 0 && traffic.clicks === 0 ? (
          <Empty title="No page views yet">
            The counter writes through /api/pv on the website; it needs SUPABASE_URL and
            SUPABASE_SERVICE_ROLE_KEY on the waves website Vercel project.
          </Empty>
        ) : (
          <>
            <div className="tiles">
              <Tile label="Page views" value={n(traffic.views)} />
              <Tile label="Get-app clicks" value={n(traffic.clicks)} />
              <Tile label="Click-through" value={formatPct(ctr)} sub="clicks / views" />
            </div>
            <Bars label="Page views per day" rows={fillDays(traffic.daily, days)} />
          </>
        )}
      </Card>

      {traffic.views > 0 ? (
        <>
          <ShareTable title="Top pages" rows={traffic.pages} total={traffic.views} />
          <ShareTable title="Top referrers" rows={traffic.referrers} total={traffic.views} />
          <ShareTable title="UTM campaigns" rows={traffic.campaigns} total={traffic.views} />
          <ShareTable title="Countries" rows={traffic.countries} total={traffic.views} />
          <ShareTable title="Devices" rows={traffic.devices} total={traffic.views} />
          <Card title="Get-app clicks by source" eyebrow="utm_source, else referrer, else direct">
            <TableScroll>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Source</th>
                    <th scope="col" className="n">
                      Views
                    </th>
                    <th scope="col" className="n">
                      Clicks
                    </th>
                    <th scope="col" className="n">
                      CTR
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {traffic.sources.map((r) => (
                    <tr key={r.label}>
                      <th scope="row">{r.label}</th>
                      <td className="n">{n(r.views)}</td>
                      <td className="n">{n(r.clicks)}</td>
                      <td className="n">{formatPct(clickThrough(r.clicks, r.views))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </Card>
        </>
      ) : null}

      <Seo result={seo} />
      <Speed rows={speed} error={speedError} />
    </>
  );
}
