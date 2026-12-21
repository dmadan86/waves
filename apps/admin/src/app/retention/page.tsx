import { Bars } from '@/components/Bars';
import { Badge, Card, Lede, PageHeader, TableScroll, Tile } from '@/components/ui';
import { ascReport } from '@/lib/ascReports';
import { playReport } from '@/lib/playReports';
import { lastDays, totals, type StoreReport } from '@/lib/uninstalls';

export const dynamic = 'force-dynamic';

const n = (v: number) => v.toLocaleString('en-IN');

const SETUP: Record<'Android' | 'iOS', string[]> = {
  Android: [
    'In Google Cloud, create a service account and a JSON key. Do not commit it.',
    'In Play Console > Users and permissions, invite its email with "View app information and download bulk reports".',
    'Set PLAY_REPORTS_SA_JSON on the admin deployment to the key JSON, then redeploy.',
  ],
  iOS: [
    'In App Store Connect > Users and Access > Integrations, create an API key with the Admin or Sales and Reports role.',
    'Set ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (the .p8 text) and ASC_APP_ID (numeric Apple id) on the admin deployment, then redeploy.',
    'Open this page once: it requests the report, and Apple needs about a day to generate it.',
  ],
};

function Platform({ name, report }: { name: 'Android' | 'iOS'; report: StoreReport }) {
  if (report.status === 'ok') {
    const days = lastDays(report.days);
    const t = totals(days);
    return (
      <Card title={name} eyebrow="Last 30 days">
        <div className="tiles">
          <Tile label="Installs" value={n(t.installs)} />
          <Tile label="Uninstalls" value={n(t.uninstalls)} />
          <Tile label="Net" value={n(t.net)} />
        </div>
        <Bars
          label={`${name} uninstalls per day`}
          rows={days.map((d) => ({ day: d.day, value: d.uninstalls }))}
        />
        <TableScroll>
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col" className="n">
                  Installs
                </th>
                <th scope="col" className="n">
                  Uninstalls
                </th>
              </tr>
            </thead>
            <tbody>
              {[...days]
                .reverse()
                .slice(0, 7)
                .map((d) => (
                  <tr key={d.day}>
                    <th scope="row">{d.day}</th>
                    <td className="n">{n(d.installs)}</td>
                    <td className="n">{n(d.uninstalls)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>
    );
  }
  return (
    <Card title={name} eyebrow="Store totals">
      {report.status === 'not_connected' ? (
        <>
          <Badge>Connect {name === 'Android' ? 'Play' : 'App Store'} reports</Badge>
          <ol className="small">
            {SETUP[name].map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <Badge tone={report.status === 'error' ? 'danger' : 'warn'}>
            {report.status === 'error' ? 'Could not read' : 'Waiting for Apple'}
          </Badge>
          <p className="small muted">{report.message}</p>
        </>
      )}
    </Card>
  );
}

export default async function RetentionPage() {
  const [play, asc] = await Promise.all([playReport(), ascReport()]);
  return (
    <main className="page">
      <PageHeader eyebrow="Growth" title="Uninstalls" />
      <Lede>
        Store numbers are counts from Google Play and App Store Connect. The &quot;Probably
        uninstalled&quot; badge on a user is an estimate: it needs notifications to have been
        allowed, because it comes from a push token the phone no longer accepts.
      </Lede>
      <Platform name="Android" report={play} />
      <Platform name="iOS" report={asc} />
    </main>
  );
}
