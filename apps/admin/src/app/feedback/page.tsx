import { TestSwitch, showTest } from '@/components/TestSwitch';
import { Icon } from '@/components/icons';
import { Badge, Card, Empty, Lede, PageHeader, Stat, type Tone } from '@/components/ui';
import { feedback } from '@/lib/data';

export const dynamic = 'force-dynamic';

const KINDS = ['general', 'bug', 'idea', 'deletion'] as const;

const KIND_LABEL: Record<string, string> = {
  general: 'General',
  bug: 'Broken',
  idea: 'Idea',
  deletion: 'Left',
};

const KIND_ICON = {
  general: Icon.message,
  bug: Icon.linkBroken,
  idea: Icon.lightbulb,
  deletion: Icon.document,
};

/**
 * The card slugs, spelled the way the app spells them to a person. An unknown
 * slug is printed raw rather than hidden: a build newer than this console is
 * the likeliest reason, and a topic nobody can read still tells you one exists.
 */
const TOPIC_LABEL: Record<string, string> = {
  splitting: 'Splitting',
  receipts: 'Receipts',
  voice: 'Voice',
  groups: 'Groups',
  speed: 'Speed',
  design: 'Design',
  bug: 'Broken',
  idea: 'Idea',
};

const KIND_TONE: Record<string, Tone> = {
  general: 'neutral',
  bug: 'danger',
  idea: 'warn',
  deletion: 'accent',
};

const PLATFORMS = ['android', 'ios', 'web'];
const PERIODS: Record<string, string> = {
  '7': 'Last 7 days',
  '30': 'Last 30 days',
  '90': 'Last 90 days',
};

type Params = { test?: string; type?: string; platform?: string; days?: string };

/** Start of the period in epoch ms (0 = all time). Outside the component: lint treats Date.now in render as impure. */
function sinceMs(days: number): number {
  return days ? Date.now() - days * 86_400_000 : 0;
}

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const show = showTest(sp.test);
  const type = KINDS.find((k) => k === sp.type);
  const platform = PLATFORMS.find((p) => p === sp.platform);
  const days = PERIODS[sp.days ?? ''] ? Number(sp.days) : 0;
  const since = sinceMs(days);

  // The RPC takes no filters, so fetch the most it is asked for and narrow here.
  const all = await feedback(500, show);
  const inScope = all.filter(
    (r) => (!platform || r.platform === platform) && Date.parse(r.created_at) >= since,
  );
  const counts = inScope.reduce<Record<string, number>>((tally, row) => {
    tally[row.kind] = (tally[row.kind] ?? 0) + 1;
    return tally;
  }, {});
  const rows = type ? inScope.filter((r) => r.kind === type) : inScope;

  return (
    <main className="page">
      <PageHeader
        eyebrow="Signals"
        title="Feedback"
        actions={
          <>
            <span className="small muted">Newest {rows.length}</span>
            <TestSwitch path="/feedback" show={show} />
          </>
        }
      />

      <Lede>
        There is no author column here and no way to ask for one. Knowing who complained is not
        needed in order to act on a complaint. Where it says <em>account deleted</em>, the person
        has since erased themselves — their words are kept on purpose, because why somebody leaves
        is the most useful thing they ever write, and cascading it away at that moment would destroy
        exactly that.
      </Lede>

      <div className="cols-4">
        {KINDS.map((kind) => (
          <Stat
            key={kind}
            label={KIND_LABEL[kind]!}
            value={String(counts[kind] ?? 0)}
            icon={KIND_ICON[kind]}
          />
        ))}
      </div>

      <form action="/feedback" className="filter-row" role="search">
        {show ? <input type="hidden" name="test" value="show" /> : null}
        <select name="type" defaultValue={type ?? ''} aria-label="Type">
          <option value="">Type: All</option>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <select name="platform" defaultValue={platform ?? ''} aria-label="Platform">
          <option value="">Platform: All</option>
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <span className="cal">
          {Icon.calendar}
          <select name="days" defaultValue={days ? String(days) : ''} aria-label="Period">
            {Object.entries(PERIODS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
            <option value="">All time</option>
          </select>
        </span>
        <button type="submit" className="btn">
          Apply
        </button>
      </form>

      <Card bare>
        {rows.length === 0 ? (
          <Empty title="Nothing here" migration="20260808230000_feedback_and_erasure">
            No feedback matches these filters.
          </Empty>
        ) : (
          <ul className="feed">
            {rows.map((row) => {
              const meta = [
                new Date(row.created_at).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
                row.platform,
                row.app_version ? `v${row.app_version}` : null,
                row.country_code,
                row.locale,
              ].filter(Boolean);
              return (
                <li key={row.id}>
                  <div className="meta">
                    <Badge tone={KIND_TONE[row.kind] ?? 'neutral'}>
                      {KIND_LABEL[row.kind] ?? row.kind}
                    </Badge>
                    {(row.topics ?? []).map((topic) => (
                      <Badge key={topic} tone="neutral">
                        {TOPIC_LABEL[topic] ?? topic}
                      </Badge>
                    ))}
                    {row.rating ? (
                      <span className="stars" role="img" aria-label={`${row.rating} out of 5`}>
                        {'★'.repeat(row.rating)}
                      </span>
                    ) : null}
                  </div>
                  <div className="meta">
                    <time dateTime={row.created_at}>{meta.join(' • ')}</time>
                    {row.from_deleted_account ? (
                      <span className="gone">• account deleted</span>
                    ) : null}
                  </div>
                  <p>{row.message}</p>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </main>
  );
}
