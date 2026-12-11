import { AskCostTrend } from '@/components/charts/AskCostTrend';
import { Icon } from '@/components/icons';
import { showTest, TestSwitch } from '@/components/TestSwitch';
import { Badge, Card, Empty, Lede, PageHeader, TableScroll, Tile } from '@/components/ui';
import {
  activeUsers,
  askAdsWatched,
  askCostSeries,
  askCostTotals,
  count,
  formatCost,
  ratio,
  toMajor,
  topUserRows,
} from '@/lib/askCosts';
import {
  monthlyEstimate,
  repeatedQuestions,
  savingScale,
  summarizeLocalizable,
} from '@/lib/askLocalizable';
import { adPlacements, askCosts, askLog, askTopUsers, switcherBonusStats } from '@/lib/data';

export const dynamic = 'force-dynamic';

const PERIODS = [1, 7, 30, 90, 365];
/** The migration that gives the log its per-row cost, a test filter and top users a name. */
const MIGRATION = '20270328090000_admin_ask_names_and_test_filter';
const TOP_LIMIT = 500;
/** The AI rows read for the "could be on the phone" and repeat tables (the RPC's cap). */
const AI_ROWS = 500;

const num = (v: number) => v.toLocaleString('en-US');
const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

/**
 * What Ask costs to run, and how much of it the phone could have saved.
 *
 * Questions the phone answers (chips, phone readers, actions, export) are free.
 * Only the model costs: billed to Pro's monthly allowance or the user's
 * credits, and to Waves at the model's token price either way. The page puts
 * the cost next to the share of questions that reached the model, the people
 * who drove it, and the AI questions a phone reader or a cache could have
 * answered instead.
 */
export default async function AskCostsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; test?: string }>;
}) {
  const sp = await searchParams;
  const days = PERIODS.includes(Number(sp.days)) ? Number(sp.days) : 30;
  const show = showTest(sp.test);
  const today = new Date().toISOString().slice(0, 10);

  const [dayRows, topRaw, aiPage, placements, switcherRows] = await Promise.all([
    askCosts(days, show),
    askTopUsers(days, show, TOP_LIMIT),
    askLog({ days, source: 'ai', limit: AI_ROWS, offset: 0, includeTest: show }),
    adPlacements(days, show).catch(() => []),
    // null: the RPC failed (permissions, timeout); [] from call(): the migration is not applied.
    switcherBonusStats(days, show).catch((error: unknown) => {
      console.error(error);
      return null;
    }),
  ]);
  // Free Ask questions granted once for importing another app's history.
  const switcher = switcherRows?.[0] ?? null;

  const totals = askCostTotals(dayRows);
  const currency = totals.currency;
  const cost = (minor: number) => formatCost(minor, currency);
  const users = activeUsers(topRaw, TOP_LIMIT, totals);
  const perAnswer = ratio(totals.costMinor, totals.aiCalls);
  const perUser = ratio(totals.costMinor, users.n);
  const adsWatched = askAdsWatched(placements);
  const series = askCostSeries(dayRows, Math.min(days, 365), today).map((p) => ({
    day: p.day,
    cost: toMajor(p.costMinor, currency),
    aiPct: p.aiShare === null ? null : p.aiShare * 100,
  }));
  const top = topUserRows(topRaw).slice(0, 50);

  // Rows logged before the cost column existed are priced at the period's average.
  const fallback = perAnswer ?? 0;
  // A figure resting on that average is an estimate, and says so.
  const est = (text: string, estimated: number | boolean) =>
    estimated ? (
      <span title="Estimate: no cost was logged for some rows, priced at the period's average AI answer">
        ~{text}
      </span>
    ) : (
      text
    );
  const local = summarizeLocalizable(aiPage.rows, today, fallback);
  const repeats = repeatedQuestions(aiPage.rows, today, fallback);
  const sampled = aiPage.total > aiPage.rows.length;
  // Scale the sample's saving to every AI question in the period, then to a month.
  const scale = savingScale({
    read: local.total,
    returned: aiPage.rows.length,
    total: aiPage.total,
  });
  const monthlySaving = monthlyEstimate(local.costMinor * scale, days);

  const q = show ? '&test=show' : '';
  const logHref = (source?: string) =>
    `/ask-log?days=${days}${source ? `&source=${encodeURIComponent(source)}` : ''}`;

  return (
    <main className="page">
      <PageHeader
        eyebrow="Signals"
        title="Ask usage and cost"
        actions={
          <span className="row" style={{ gap: '0.75rem' }}>
            <nav className="seg" aria-label="Period">
              {PERIODS.map((d) => (
                <a
                  key={d}
                  href={`/ask-costs?days=${d}${q}`}
                  aria-current={d === days ? 'page' : undefined}
                >
                  {d === 1 ? '1 day' : `${d} days`}
                </a>
              ))}
            </nav>
            <TestSwitch path="/ask-costs" show={show} query={{ days: String(days) }} />
            <a className="btn btn-quiet btn-sm" href={logHref()}>
              Ask log
            </a>
          </span>
        }
      />

      <Lede>
        Every question asked in Ask, where it was answered, and what the model cost. Answers on the
        phone cost nothing; only the model has a price, paid from Pro&rsquo;s monthly allowance or
        the person&rsquo;s credits. Last {days === 1 ? 'day' : `${days} days`}, UTC
        {show ? ', test accounts included' : ', test accounts hidden'}.
      </Lede>

      <div className="autofit">
        <Tile
          label="Questions"
          value={num(totals.questions)}
          sub={`${num(users.n)}${users.exact ? '' : '+'} people`}
        />
        <Tile
          label="Answered on phone"
          value={pct(ratio(totals.phone, totals.questions))}
          sub="chip, phone, action, export"
        />
        <Tile
          label="Answered by AI"
          value={pct(ratio(totals.bySource.ai, totals.questions))}
          sub={`${num(totals.bySource.ai)} questions`}
        />
        <Tile
          label="No match"
          value={pct(ratio(totals.bySource.no_match, totals.questions))}
          sub={`${num(totals.bySource.pro_prompt)} hit the Pro prompt`}
        />
        <Tile
          label="AI calls"
          value={num(totals.aiCalls)}
          sub={`${num(totals.inputTokens)} in · ${num(totals.outputTokens)} out tokens`}
        />
        <Tile label="Model cost" value={cost(totals.costMinor)} sub={currency} />
        <Tile
          label="Cost per AI answer"
          value={perAnswer === null ? '—' : cost(perAnswer)}
          sub="model cost ÷ AI calls"
        />
        <Tile
          label="Cost per active user"
          value={perUser === null ? '—' : cost(perUser)}
          sub={users.exact ? 'model cost ÷ people who asked' : 'over a floor of people'}
        />
        <Tile
          label="Credits spent"
          value={num(totals.creditsSpent)}
          sub="on AI answers past the plan"
        />
        <Tile
          label="Ads watched for Ask"
          value={adsWatched === null ? '—' : num(adsWatched)}
          sub={adsWatched === null ? 'no Ask placement logged yet' : 'rewarded, finished'}
        />
        <Tile
          label="Switcher bonuses"
          value={switcher ? num(count(switcher.grants)) : '—'}
          sub={
            switcher
              ? `${num(count(switcher.credits))} credits · ${num(count(switcher.grants_ever))} ever`
              : switcherRows === null
                ? 'could not load'
                : 'needs 20270330090000_switcher_bonus'
          }
        />
      </div>

      <h2 className="section">Daily cost and AI share</h2>
      <Card
        note={
          <>
            {Icon.info} Purple is the model&rsquo;s cost per day; amber the share of that
            day&rsquo;s questions the model answered. Both rising together means a question the
            phone should learn; cost alone rising means more people.
          </>
        }
      >
        {dayRows.length === 0 ? (
          <Empty title="No Ask usage yet" migration={MIGRATION}>
            Nothing logged in the last {days} days.
          </Empty>
        ) : (
          <AskCostTrend points={series} currency={currency} />
        )}
      </Card>

      <h2 className="section">By source</h2>
      <Card bare>
        <TableScroll>
          <table>
            <caption className="sr-only">Questions per answer source</caption>
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col" className="n">
                  Questions
                </th>
                <th scope="col" className="n">
                  Share
                </th>
                <th scope="col">Log</th>
              </tr>
            </thead>
            <tbody>
              {(Object.entries(totals.bySource) as [string, number][]).map(([source, n]) => (
                <tr key={source}>
                  <td>
                    <code>{source}</code>
                  </td>
                  <td className="n">{num(n)}</td>
                  <td className="n">{pct(ratio(n, totals.questions))}</td>
                  <td>
                    <a href={logHref(source)}>See exchanges</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Card>

      <h2 className="section">Top users</h2>
      <Card
        bare
        note={
          <>
            {Icon.info} The people whose questions cost the most. A name opens the Users list
            filtered to it.
          </>
        }
      >
        {top.length === 0 ? (
          <Empty title="No one asked the model" migration={MIGRATION}>
            No AI answers in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">People by Ask model cost</caption>
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col" className="n">
                    Questions
                  </th>
                  <th scope="col" className="n">
                    AI calls
                  </th>
                  <th scope="col" className="n">
                    AI share
                  </th>
                  <th scope="col" className="n">
                    Cost
                  </th>
                  <th scope="col" className="n">
                    Credits
                  </th>
                  <th scope="col">Last asked</th>
                </tr>
              </thead>
              <tbody>
                {top.map((u) => (
                  <tr key={u.profileId}>
                    <td>
                      {u.name ? (
                        <a
                          href={`/users?name=${encodeURIComponent(u.name)}${show ? '&test=show' : ''}`}
                        >
                          {u.name}
                        </a>
                      ) : (
                        <span className="muted">no name</span>
                      )}{' '}
                      <code className="small muted" title={u.profileId}>
                        {u.profileId.slice(0, 8)}
                      </code>
                    </td>
                    <td className="n">{num(u.questions)}</td>
                    <td className="n">{num(u.aiCalls)}</td>
                    <td className="n">{pct(u.aiShare)}</td>
                    <td className="n">{cost(u.costMinor)}</td>
                    <td className="n">{num(u.creditsSpent)}</td>
                    <td className="muted">{when(u.lastAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>

      <h2 className="section">Could be answered on the phone</h2>
      <div className="autofit">
        <Tile
          label="AI questions read"
          value={num(local.total)}
          sub={sampled ? `newest of ${num(aiPage.total)}` : 'all in the period'}
        />
        <Tile
          label="A phone reader would take"
          value={pct(ratio(local.matched, local.total))}
          sub={`${num(local.matched)} questions`}
        />
        <Tile
          label="Their cost"
          value={est(cost(local.costMinor), local.estimated)}
          sub={
            local.estimated
              ? `in the rows read; ${num(local.estimated)} estimated`
              : 'in the rows read'
          }
        />
        <Tile
          label="Estimated monthly saving"
          value={cost(monthlySaving)}
          sub={sampled ? 'scaled to every AI question, per 30 days' : 'per 30 days at this rate'}
        />
      </div>
      <Card
        bare
        note={
          <>
            {Icon.info} Read on the masked text with the phone&rsquo;s own spend parser (
            <code>parseSpendQuery</code>) and keyword classes for the record readers: dates and
            renewals, loans, subscriptions, kids, export, upcoming bills, balances. A row with no
            cost of its own is priced at the period&rsquo;s average AI answer, and its figure is
            marked ~ as an estimate.
          </>
        }
      >
        {local.byClass.length === 0 ? (
          <Empty title="Nothing the phone could take" migration={MIGRATION}>
            No AI question in the last {days} days matches a phone reader.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">
                AI questions a phone reader could answer, by kind
              </caption>
              <thead>
                <tr>
                  <th scope="col">Reader</th>
                  <th scope="col" className="n">
                    Questions
                  </th>
                  <th scope="col" className="n">
                    Cost
                  </th>
                  <th scope="col" className="n">
                    Per month
                  </th>
                </tr>
              </thead>
              <tbody>
                {local.byClass.map((c) => (
                  <tr key={c.cls}>
                    <td>{c.label}</td>
                    <td className="n">{num(c.n)}</td>
                    <td className="n">{est(cost(c.costMinor), c.estimated)}</td>
                    <td className="n">{cost(monthlyEstimate(c.costMinor * scale, days))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>

      {local.recent.length > 0 ? (
        <Card bare title="Recent ones" actions={<a href={logHref('ai')}>All AI exchanges →</a>}>
          <TableScroll>
            <table>
              <caption className="sr-only">Recent AI questions a phone reader could answer</caption>
              <thead>
                <tr>
                  <th scope="col">Question</th>
                  <th scope="col">Reader</th>
                  <th scope="col" className="n">
                    Cost
                  </th>
                  <th scope="col">When</th>
                </tr>
              </thead>
              <tbody>
                {local.recent.map((r, i) => (
                  <tr key={`${r.at}-${i}`}>
                    <td>{r.question}</td>
                    <td>
                      <Badge tone="ok">{r.label}</Badge>
                    </td>
                    <td className="n">{est(cost(r.costMinor), r.estimated)}</td>
                    <td className="muted">{when(r.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </Card>
      ) : null}

      <h2 className="section">Most repeated AI questions</h2>
      <Card
        bare
        note={
          <>
            {Icon.info} AI questions grouped by their normalized text (lowercase, numbers as #,
            spacing trimmed). Each group after its first answer is what a cache would have saved. A
            cost marked ~ includes rows with no logged cost, priced at the average.
          </>
        }
      >
        {repeats.length === 0 ? (
          <Empty title="No repeats" migration={MIGRATION}>
            No AI question was asked twice in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">AI questions asked more than once</caption>
              <thead>
                <tr>
                  <th scope="col">Question</th>
                  <th scope="col" className="n">
                    Times
                  </th>
                  <th scope="col" className="n">
                    Cost
                  </th>
                  <th scope="col">Phone reader</th>
                  <th scope="col">Last asked</th>
                </tr>
              </thead>
              <tbody>
                {repeats.map((r) => (
                  <tr key={r.key}>
                    <td>
                      {r.example}
                      {r.example.toLocaleLowerCase() !== r.key ? (
                        <div className="small muted">
                          <code>{r.key}</code>
                        </div>
                      ) : null}
                    </td>
                    <td className="n">{num(r.n)}</td>
                    <td className="n">{est(cost(r.costMinor), r.estimated)}</td>
                    <td>
                      {r.cls ? <Badge tone="ok">{r.cls}</Badge> : <span className="muted">—</span>}
                    </td>
                    <td className="muted">{when(r.lastAt)}</td>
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
