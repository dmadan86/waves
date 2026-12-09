import Link from 'next/link';

import { Bars } from '@/components/Bars';
import { Icon } from '@/components/icons';
import { Badge, Card, Empty, Lede, PageHeader, Stat, TableScroll } from '@/components/ui';
import { countryLabel } from '@/lib/country';
import { logins, signInPeople, type SignInPerson } from '@/lib/data';

export const dynamic = 'force-dynamic';

/** The ranges on offer, in days. 365 stays inside the function's 400-day cap. */
const PERIODS = [7, 30, 90, 180, 365] as const;
const DEFAULT_PERIOD = 30;

type Params = { days?: string; day?: string };

const num = (value: number | string) => Number(value).toLocaleString('en-IN');

/** `YYYY-MM-DD` of a UTC day, `back` days before today. Outside render: lint treats Date.now there as impure. */
function utcDay(back = 0): string {
  return new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
}

/** Every day of the range, oldest first, so empty days still get a bar. */
function rangeDays(days: number): string[] {
  return Array.from({ length: days }, (_, i) => utcDay(days - 1 - i));
}

function prettyDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function when(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

function dateOnly(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

/** 'ios 27.0' → 'iOS', the same reading the Users page gives. */
function appType(platform: string | null): string {
  const os = (platform ?? '').split(' ')[0]?.toLowerCase();
  if (os === 'ios') return 'iOS';
  if (os === 'android') return 'Android';
  if (os === 'web') return 'Web';
  return os || '—';
}

function href(days: number, day?: string): string {
  const p = new URLSearchParams();
  if (days !== DEFAULT_PERIOD) p.set('days', String(days));
  if (day) p.set('day', day);
  const qs = p.toString();
  return qs ? `/sign-ins?${qs}` : '/sign-ins';
}

/** What to type into the Users search to land on this person. */
function userSearch(person: SignInPerson): string | null {
  const key = person.email ?? person.display_name;
  return key ? `/users?name=${encodeURIComponent(key)}` : null;
}

export default async function SignIns({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const asked = Number(params.days);
  const days = (PERIODS as readonly number[]).includes(asked) ? asked : DEFAULT_PERIOD;
  const allDays = rangeDays(days);
  const from = allDays[0]!;
  const to = allDays[allDays.length - 1]!;
  // A day from the link, but only one inside the range on screen.
  const day = params.day && allDays.includes(params.day) ? params.day : undefined;

  const [perDay, people] = await Promise.all([
    logins(days),
    signInPeople({ from: day ?? from, to: day ?? to }),
  ]);

  const counts = new Map(
    perDay.rows.map((row) => [String(row.day).slice(0, 10), Number(row.sign_ins)]),
  );
  const bars = allDays.map((d) => ({ day: d, value: counts.get(d) ?? 0 }));
  const busiest = bars.reduce((best, row) => (row.value > best.value ? row : best), bars[0]!);
  const unavailable = perDay.unavailable ?? people.unavailable;

  const scope = day ? prettyDay(day) : `the last ${days} days`;

  return (
    <main className="page">
      <PageHeader eyebrow="People" title="Sign-ins" />
      <Lede>
        Who opened a new session, by day. Click a bar to see the people behind it. Test accounts are
        left out.
      </Lede>

      <nav className="tabs" aria-label="Period">
        {PERIODS.map((p) => (
          <Link key={p} href={href(p)} aria-current={p === days ? 'page' : undefined}>
            {p === 365 ? 'Last year' : `Last ${p} days`}
          </Link>
        ))}
      </nav>

      {unavailable ? (
        <Card>
          <Empty title="Sign-in history could not be read">
            <code>{unavailable}</code>
          </Empty>
        </Card>
      ) : (
        <>
          <div className="cols-3">
            <Stat
              label={day ? 'People that day' : 'People who signed in'}
              value={num(people.total)}
              sub={day ? prettyDay(day) : `each counted once, last ${days} days`}
              icon={Icon.users}
            />
            <Stat
              label="New sign-ups among them"
              value={num(people.new)}
              sub={`${num(Math.max(people.total - people.new, 0))} returning`}
              dir={people.new > 0 ? 'up' : 'flat'}
              icon={Icon.plus}
            />
            <Stat
              label="Busiest day"
              value={busiest.value > 0 ? num(busiest.value) : '0'}
              sub={busiest.value > 0 ? prettyDay(busiest.day) : 'no sign-ins in this range'}
              icon={Icon.calendar}
            />
          </div>

          <h2 className="section">Per day</h2>
          <Card
            bare
            note="Each person counted once a day. A sign-out deletes its session, so these are a floor, not an exact count. Days are UTC."
          >
            <Bars
              label="People signing in per day"
              rows={bars}
              href={(d) => href(days, d)}
              selected={day}
            />
            <div className="bar-axis small muted">
              <span>{prettyDay(from)}</span>
              <span>{prettyDay(to)}</span>
            </div>
          </Card>

          <h2 className="section">Who signed in, {scope}</h2>
          <Card
            bare
            actions={
              day ? (
                <Link className="btn btn-quiet" href={href(days)}>
                  Show the whole range
                </Link>
              ) : undefined
            }
            title={`${num(people.total)} ${people.total === 1 ? 'person' : 'people'}`}
            eyebrow={day ? prettyDay(day) : `Last ${days} days`}
            note={
              people.rows.length < people.total
                ? `Showing the ${num(people.rows.length)} most recent of ${num(people.total)}. Pick a day to narrow it.`
                : `${num(people.guests)} of them guests.`
            }
          >
            {people.rows.length === 0 ? (
              <Empty title="Nobody in this range">
                No one outside the test accounts started a session{' '}
                {day ? 'that day' : 'in this range'}.
              </Empty>
            ) : (
              <TableScroll>
                <table>
                  <caption className="sr-only">People who signed in, {scope}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Person</th>
                      <th scope="col">Signed up</th>
                      <th scope="col" className="n">
                        Sign-ins
                      </th>
                      {day ? null : (
                        <th scope="col" className="n">
                          Days
                        </th>
                      )}
                      <th scope="col">Last sign-in (IST)</th>
                      <th scope="col">App</th>
                      <th scope="col">Country</th>
                    </tr>
                  </thead>
                  <tbody>
                    {people.rows.map((person) => {
                      const link = userSearch(person);
                      const name = person.display_name || person.email || 'No name';
                      return (
                        <tr key={person.id}>
                          <th scope="row" style={{ fontWeight: 600 }}>
                            {link ? <Link href={link}>{name}</Link> : name}{' '}
                            {person.is_anonymous ? <Badge>guest</Badge> : null}
                            {person.email && person.display_name ? (
                              <div className="small muted">{person.email}</div>
                            ) : null}
                          </th>
                          <td>
                            {dateOnly(person.signed_up_at)}{' '}
                            {person.is_new ? <Badge tone="ok">new</Badge> : null}
                          </td>
                          <td className="n">{num(person.sessions)}</td>
                          {day ? null : <td className="n">{num(person.days)}</td>}
                          <td>{when(person.last_in)}</td>
                          <td>
                            {appType(person.platform)}
                            {person.app_version ? (
                              <span className="small muted"> {person.app_version}</span>
                            ) : null}
                          </td>
                          <td>{countryLabel(person.country_code) ?? '—'}</td>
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
