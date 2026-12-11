import Link from 'next/link';

import { Icon } from '@/components/icons';
import { ShareBar } from '@/components/ShareBar';
import { showTest, TestSwitch } from '@/components/TestSwitch';
import { Card, Empty, Lede, PageHeader, Stat, TableScroll } from '@/components/ui';
import { signInMethods } from '@/lib/data';

export const dynamic = 'force-dynamic';

const PERIODS = [7, 30, 90, 180, 365] as const;
const MIGRATION = '20270406090000_admin_sign_in_methods';

const num = (v: number | string) => Number(v).toLocaleString('en-IN');

export default async function SignInMethodsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; test?: string }>;
}) {
  const sp = await searchParams;
  const asked = Number(sp.days);
  const days = (PERIODS as readonly number[]).includes(asked) ? asked : 30;
  const show = showTest(sp.test);
  const data = await signInMethods(days, show);
  const query = (p: number) => `/sign-in-methods?days=${p}${show ? '&test=show' : ''}`;

  const providers = data?.providers ?? [];
  const weeks = [...new Set((data?.weekly ?? []).map((w) => w.week))];
  const count = (week: string, provider: string) =>
    data?.weekly.find((w) => w.week === week && w.provider === provider)?.users ?? 0;
  const peak = Math.max(
    1,
    ...weeks.map((w) => providers.reduce((a, p) => a + count(w, p.provider), 0)),
  );

  return (
    <main className="page">
      <PageHeader
        eyebrow="People"
        title="Sign-in methods"
        actions={<TestSwitch path="/sign-in-methods" show={show} query={{ days: String(days) }} />}
      />
      <Lede>
        How people sign in: Google, Apple, email, phone. Guests and deleted accounts are left out. A
        person with two methods linked counts under both, so shares can add up to more than 100%.
      </Lede>

      <nav className="tabs" aria-label="Period">
        {PERIODS.map((p) => (
          <Link key={p} href={query(p)} aria-current={p === days ? 'page' : undefined}>
            Last {p} days
          </Link>
        ))}
      </nav>

      {data === null || providers.length === 0 ? (
        <Empty title="No sign-in methods yet" migration={MIGRATION}>
          Nothing to show.
        </Empty>
      ) : (
        <>
          <div className="cols-3">
            <Stat label="People" value={num(data.total)} icon={Icon.users} />
            <Stat label="With more than one method" value={num(data.multi)} icon={Icon.plus} />
          </div>

          <h2 className="section">By method</h2>
          <Card bare title={`${num(data.total)} people`} eyebrow={`New = last ${days} days`}>
            <TableScroll>
              <table>
                <caption className="sr-only">People by sign-in method</caption>
                <thead>
                  <tr>
                    <th scope="col">Method</th>
                    <th scope="col" className="n">
                      People
                    </th>
                    <th scope="col" className="n">
                      New
                    </th>
                    <th scope="col" className="n">
                      Signed in 7 days
                    </th>
                    <th scope="col" className="n">
                      Signed in 30 days
                    </th>
                    <th scope="col">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {providers.map((r) => (
                    <tr key={r.provider}>
                      <th scope="row" style={{ fontWeight: 600 }}>
                        {r.provider}
                      </th>
                      <td className="n">{num(r.users)}</td>
                      <td className="n">{num(r.new_users)}</td>
                      <td className="n">{num(r.active_7d)}</td>
                      <td className="n">{num(r.active_30d)}</td>
                      <td>
                        <ShareBar pct={Number(r.share)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </Card>

          <h2 className="section">New sign-ups per week</h2>
          <Card bare title="By method" eyebrow={`Weeks starting Monday, last ${days} days`}>
            {weeks.length === 0 ? (
              <Empty title="No sign-ups" migration={MIGRATION}>
                Nobody linked a method in the last {days} days.
              </Empty>
            ) : (
              <TableScroll>
                <table>
                  <caption className="sr-only">New sign-ups per week by method</caption>
                  <thead>
                    <tr>
                      <th scope="col">Week</th>
                      {providers.map((p) => (
                        <th key={p.provider} scope="col" className="n">
                          {p.provider}
                        </th>
                      ))}
                      <th scope="col">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {weeks.map((w) => {
                      const total = providers.reduce((a, p) => a + count(w, p.provider), 0);
                      return (
                        <tr key={w}>
                          <th scope="row" style={{ fontWeight: 600 }}>
                            {w}
                          </th>
                          {providers.map((p) => (
                            <td key={p.provider} className="n">
                              {num(count(w, p.provider))}
                            </td>
                          ))}
                          <td>
                            <ShareBar pct={(100 * total) / peak} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </Card>
        </>
      )}
    </main>
  );
}
