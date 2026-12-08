import { Card, Empty, Lede, PageHeader, TableScroll, Tile } from '@/components/ui';
import { otaInstalls } from '@/lib/data';
import { summarise } from '@/lib/otaUpdates';

export const dynamic = 'force-dynamic';

const n = (v: number) => v.toLocaleString('en-IN');
const pct = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : '-';
const when = (iso: string | null) => (iso ? iso.slice(0, 16).replace('T', ' ') + ' UTC' : '-');

export default async function AppUpdates() {
  const groups = summarise(await otaInstalls());
  return (
    <>
      <PageHeader eyebrow="Growth" title="App updates" />
      <Lede>
        Installs that asked the OTA server for an update, counted by a hashed client id (one per
        install, no device id stored). Counts start from the day the logging was deployed. Adoption
        is out of installs seen in the last 7 days; a phone only counts once it has opened the app.
      </Lede>

      {groups.length === 0 ? (
        <Card bare>
          <Empty title="No update checks yet" migration="20270315090000_ota_checkins">
            Phones appear here after they next open the app, once the ota function is deployed.
          </Empty>
        </Card>
      ) : (
        groups.map((g) => (
          <Card
            key={`${g.platform}|${g.runtime}|${g.channel}`}
            title={`${g.platform} · ${g.runtime}`}
            eyebrow={g.channel}
          >
            <p className="small muted">
              Latest:{' '}
              {g.latest
                ? `${g.latest.id.slice(0, 8)} · ${g.latest.message || 'no message'} · ${when(g.latest.createdAt)}`
                : 'nothing published'}
            </p>
            <div className="tiles">
              <Tile label="Installs, 7 days" value={n(g.installs7)} />
              <Tile label="Installs, 30 days" value={n(g.installs30)} />
              <Tile label="On latest" value={n(g.onLatest)} sub={pct(g.onLatest, g.installs7)} />
              <Tile
                label="Still built-in"
                value={n(g.onEmbedded)}
                sub={pct(g.onEmbedded, g.installs7)}
              />
              <Tile
                label="On an older update"
                value={n(g.onOlder)}
                sub={pct(g.onOlder, g.installs7)}
              />
            </div>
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
                  {g.updates.map((u) => (
                    <tr key={u.id}>
                      <th scope="row">{u.id.slice(0, 8)}</th>
                      <td>{u.message || '-'}</td>
                      <td>{when(u.createdAt)}</td>
                      <td className="n">{n(u.running)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          </Card>
        ))
      )}
    </>
  );
}
