import { Badge, Card, Empty, Lede, PageHeader, TableScroll } from '@/components/ui';
import { Icon } from '@/components/icons';
import { otaInstalls } from '@/lib/data';
import { summarise, totals, trackKey } from '@/lib/otaUpdates';

import { Filters } from './Filters';
import { Tiles } from './Tiles';

export const dynamic = 'force-dynamic';

const n = (v: number) => v.toLocaleString('en-IN');
const when = (iso: string | null) => (iso ? iso.slice(0, 16).replace('T', ' ') + ' UTC' : '—');
const PERIODS = [7, 30, 90];

export default async function AppUpdates({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; track?: string }>;
}) {
  const sp = await searchParams;
  const days = PERIODS.includes(Number(sp.days)) ? Number(sp.days) : 30;
  const all = summarise(await otaInstalls(days));
  const groups = sp.track ? all.filter((g) => trackKey(g) === sp.track) : all;
  return (
    <main className="page">
      <PageHeader eyebrow="Growth" title="App updates" />
      <Lede>
        Installs that asked the OTA server for an update, counted by a hashed client id (one per
        install, no device id stored). Counts start from the day the logging was deployed. Adoption
        is out of installs seen in the last 7 days; a phone only counts once it has opened the app.
      </Lede>

      {all.length === 0 ? (
        <Card bare>
          <Empty title="No update checks yet" migration="20270315090000_ota_checkins">
            Phones appear here after they next open the app, once the ota function is deployed.
          </Empty>
        </Card>
      ) : (
        <>
          <Filters>
            <label>
              {Icon.calendar}
              <select name="days" defaultValue={String(days)} aria-label="Period">
                {PERIODS.map((d) => (
                  <option key={d} value={d}>
                    Last {d} days
                  </option>
                ))}
              </select>
            </label>
            <label>
              {Icon.layers}
              <select name="track" defaultValue={sp.track ?? ''} aria-label="Track">
                <option value="">All tracks</option>
                {all.map((g) => (
                  <option key={trackKey(g)} value={trackKey(g)}>
                    {g.platform} · {g.runtime} · {g.channel}
                  </option>
                ))}
              </select>
            </label>
          </Filters>
          <Tiles t={totals(groups)} />
          {groups.map((g) => (
            <Card key={trackKey(g)}>
              <div className="row" style={{ marginBottom: '0.25rem' }}>
                <Badge tone="accent">{g.channel === 'production' ? 'Production' : 'Preview'}</Badge>
              </div>
              <h3>{`${g.platform} · ${g.runtime}`}</h3>
              <p className="small muted">
                {g.latest
                  ? `Latest: ${g.latest.id.slice(0, 8)} · ${g.latest.message || 'no message'} · ${when(g.latest.createdAt)}`
                  : 'Latest: nothing published'}
              </p>
              <Tiles t={g} />
              <TableScroll>
                <table>
                  <caption className="sr-only">Recent updates and installs running them</caption>
                  <thead>
                    <tr>
                      <th scope="col">Update</th>
                      <th scope="col">Message</th>
                      <th scope="col">Published</th>
                      <th scope="col" className="n">
                        Running it (7 days)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.updates.length === 0 ? (
                      <tr>
                        <td colSpan={4}>—</td>
                      </tr>
                    ) : (
                      g.updates.map((u) => (
                        <tr key={u.id}>
                          <th scope="row" className="mono">
                            {u.id.slice(0, 8)}
                          </th>
                          <td>{u.message || '—'}</td>
                          <td>{when(u.createdAt)}</td>
                          <td className="n">{n(u.running)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </TableScroll>
            </Card>
          ))}
        </>
      )}
    </main>
  );
}
