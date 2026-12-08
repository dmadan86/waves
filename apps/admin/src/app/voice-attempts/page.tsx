import { showTest, TestSwitch } from '@/components/TestSwitch';
import { Badge, Card, Empty, Lede, PageHeader, Tile } from '@/components/ui';
import { voiceAttempts, voiceOutcomes } from '@/lib/data';

export const dynamic = 'force-dynamic';

const OUTCOMES = ['ok', 'no_items', 'empty_transcript', 'error'];

/**
 * What the mic heard and the parser could not turn into an expense.
 *
 * The device reports only misses (item_count 0), silently and with the
 * person's analytics consent, so this is the raw material for improving voice
 * quick-add: the actual sentences that failed, newest first.
 */
export default async function VoiceAttemptsPage({
  searchParams,
}: {
  searchParams: Promise<{ test?: string }>;
}) {
  const show = showTest((await searchParams).test);
  const [rows, outcomes] = await Promise.all([voiceAttempts(200, show), voiceOutcomes(30)]);
  const days = new Map<string, Record<string, number>>();
  const total: Record<string, number> = {};
  for (const o of outcomes) {
    const n = Number(o.n);
    const day = days.get(o.day) ?? {};
    day[o.outcome] = (day[o.outcome] ?? 0) + n;
    days.set(o.day, day);
    total[o.outcome] = (total[o.outcome] ?? 0) + n;
  }
  const sum = (c: Record<string, number>) => OUTCOMES.reduce((a, k) => a + (c[k] ?? 0), 0);
  const failRate = (c: Record<string, number>) =>
    sum(c) ? `${Math.round(((sum(c) - (c.ok ?? 0)) / sum(c)) * 100)}%` : '–';
  const withModel = rows.filter((row) => row.used_model).length;

  return (
    <main className="page">
      <PageHeader
        eyebrow="Signals"
        title="Voice attempts"
        actions={
          <>
            <span className="small muted">newest {rows.length}</span>
            <TestSwitch path="/voice-attempts" show={show} />
          </>
        }
      />

      <h2 className="section">Last 30 days, Voice assistant requests</h2>
      <div className="cols-3">
        <Tile label="Requests" value={sum(total)} />
        <Tile label="Not understood" value={failRate(total)} sub="anything but ok" />
        <Tile label="Errors" value={total.error ?? 0} sub="upstream or other failure" />
      </div>
      <Card bare>
        {days.size === 0 ? (
          <Empty title="No counts yet">Counts start once the voice agent records outcomes.</Empty>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Day</th>
                {OUTCOMES.map((k) => (
                  <th key={k}>{k}</th>
                ))}
                <th>Not understood</th>
              </tr>
            </thead>
            <tbody>
              {[...days].map(([day, c]) => (
                <tr key={day}>
                  <td>{day}</td>
                  {OUTCOMES.map((k) => (
                    <td key={k}>{c[k] ?? 0}</td>
                  ))}
                  <td>{failRate(c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="small muted">
        Counts hold no user id, so they include test accounts. A bare clarifying question counts as
        ok.
      </p>

      <Lede>
        These are raw speech transcripts, so they can name people, amounts and places. They are read
        here and nowhere else. The profile id is kept, unlike feedback, so a confusing miss can be
        traced back to the person who spoke it and the parser tuned against real usage.
      </Lede>

      <div className="cols-3">
        <Tile label="Unparsed" value={rows.length} sub="dictations the parser could not use" />
        <Tile label="Model tier" value={withModel} />
        <Tile label="On-device" value={rows.length - withModel} />
      </div>

      <h2 className="section">Newest first</h2>
      <Card bare>
        {rows.length === 0 ? (
          <Empty title="Nothing yet">
            No transcripts yet. A dictation&apos;s text is kept only when it fails to parse and the
            person has turned on analytics.
          </Empty>
        ) : (
          <ul className="feed">
            {rows.map((row) => (
              <li key={row.id}>
                <div className="meta">
                  <Badge tone={row.used_model ? 'accent' : 'neutral'}>
                    {row.used_model ? 'model' : 'on-device'}
                  </Badge>
                  <time dateTime={row.created_at}>
                    {new Date(row.created_at).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </time>
                  {row.locale ? <span>{row.locale}</span> : null}
                  {row.platform ? <span>{row.platform}</span> : null}
                  {row.app_version ? <span>v{row.app_version}</span> : null}
                  {row.profile_id ? <code>{row.profile_id}</code> : null}
                </div>
                <p>{row.transcript}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
