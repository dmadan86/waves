import Link from 'next/link';

import { ShareBar } from '@/components/ShareBar';
import { showTest, TestSwitch } from '@/components/TestSwitch';
import { Card, Empty, Lede, PageHeader, TableScroll } from '@/components/ui';
import { usageFeatures, usagePaths, usageScreens } from '@/lib/data';
import { shareOf } from '@/lib/usage';

export const dynamic = 'force-dynamic';

const PERIODS = [7, 30, 90] as const;
/** The migration that adds the events and the waves_admin_usage_* functions. */
const MIGRATION = '20270401090000_usage_events';

const num = (v: number | string) => Number(v).toLocaleString('en-IN');
const sum = (rows: number[]) => rows.reduce((a, b) => a + Number(b), 0);

export default async function UsagePage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; test?: string }>;
}) {
  const sp = await searchParams;
  const asked = Number(sp.days);
  const days = (PERIODS as readonly number[]).includes(asked) ? asked : 30;
  const show = showTest(sp.test);
  const [features, screens, paths] = await Promise.all([
    usageFeatures(days, show),
    usageScreens(days, show),
    usagePaths(days, show),
  ]);
  const featureTotal = sum(features.map((r) => r.uses));
  const screenTotal = sum(screens.map((r) => r.views));
  const pathTotal = sum(paths.map((r) => r.moves));
  const query = (p: number) => `/usage?days=${p}${show ? '&test=show' : ''}`;

  return (
    <main className="page">
      <PageHeader
        eyebrow="Growth"
        title="Usage"
        actions={<TestSwitch path="/usage" show={show} query={{ days: String(days) }} />}
      />
      <Lede>
        Which features and screens people use, and where they go next. Route names only: never an
        id, a name or an amount. Phones on an older version send nothing.
      </Lede>

      <nav className="tabs" aria-label="Period">
        {PERIODS.map((p) => (
          <Link key={p} href={query(p)} aria-current={p === days ? 'page' : undefined}>
            Last {p} days
          </Link>
        ))}
      </nav>

      <h2 className="section">Top features</h2>
      <Card bare title={`${num(featureTotal)} uses`} eyebrow={`Last ${days} days`}>
        {features.length === 0 ? (
          <Empty title="No feature use yet" migration={MIGRATION}>
            Nothing recorded in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">Key actions by use</caption>
              <thead>
                <tr>
                  <th scope="col">Feature</th>
                  <th scope="col" className="n">
                    Uses
                  </th>
                  <th scope="col" className="n">
                    People
                  </th>
                  <th scope="col">Share</th>
                </tr>
              </thead>
              <tbody>
                {features.map((r) => (
                  <tr key={r.what}>
                    <th scope="row" style={{ fontWeight: 600 }}>
                      {r.what.replace(/_/g, ' ')}
                    </th>
                    <td className="n">{num(r.uses)}</td>
                    <td className="n">{num(r.users)}</td>
                    <td>
                      <ShareBar pct={shareOf(r.uses, featureTotal)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>

      <h2 className="section">Top screens</h2>
      <Card bare title={`${num(screenTotal)} views`} eyebrow={`Last ${days} days`}>
        {screens.length === 0 ? (
          <Empty title="No screen views yet" migration={MIGRATION}>
            Nothing recorded in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">Screens by views</caption>
              <thead>
                <tr>
                  <th scope="col">Screen</th>
                  <th scope="col" className="n">
                    Views
                  </th>
                  <th scope="col" className="n">
                    People
                  </th>
                  <th scope="col">Share</th>
                </tr>
              </thead>
              <tbody>
                {screens.map((r) => (
                  <tr key={r.screen}>
                    <th scope="row" style={{ fontWeight: 600 }}>
                      <code>{r.screen}</code>
                    </th>
                    <td className="n">{num(r.views)}</td>
                    <td className="n">{num(r.users)}</td>
                    <td>
                      <ShareBar pct={shareOf(r.views, screenTotal)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>

      <h2 className="section">Top navigation paths</h2>
      <Card bare title={`${num(pathTotal)} moves`} eyebrow={`Top 50, last ${days} days`}>
        {paths.length === 0 ? (
          <Empty title="No paths yet" migration={MIGRATION}>
            Nothing recorded in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">Screen-to-screen moves</caption>
              <thead>
                <tr>
                  <th scope="col">From</th>
                  <th scope="col">To</th>
                  <th scope="col" className="n">
                    Moves
                  </th>
                  <th scope="col" className="n">
                    People
                  </th>
                  <th scope="col">Share</th>
                </tr>
              </thead>
              <tbody>
                {paths.map((r) => (
                  <tr key={`${r.from_screen}>${r.to_screen}`}>
                    <td>
                      <code>{r.from_screen}</code>
                    </td>
                    <td>
                      <code>{r.to_screen}</code>
                    </td>
                    <td className="n">{num(r.moves)}</td>
                    <td className="n">{num(r.users)}</td>
                    <td>
                      <ShareBar pct={shareOf(r.moves, pathTotal)} />
                    </td>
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
