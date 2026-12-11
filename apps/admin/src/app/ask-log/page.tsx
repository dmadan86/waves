import { Icon } from '@/components/icons';
import {
  Badge,
  Card,
  Empty,
  Lede,
  PageHeader,
  TableScroll,
  Tile,
  type Tone,
} from '@/components/ui';
import { ASK_SOURCES, askLog, askLogSummary, type AskLogRow, type AskSource } from '@/lib/data';

export const dynamic = 'force-dynamic';

const PAGE = 100;
const PERIODS = [1, 7, 30, 90, 365];
const FEEDBACK = ['up', 'down', 'none'];
const MIGRATION = '20270325090000_ask_conversation_log';

const SOURCE_LABEL: Record<AskSource, string> = {
  chip: 'chip',
  phone: 'on phone',
  action: 'action',
  export: 'export',
  ai: 'AI',
  pro_prompt: 'Pro prompt',
  no_match: 'no match',
};

const SOURCE_TONE: Record<AskSource, Tone> = {
  chip: 'ok',
  phone: 'ok',
  action: 'ok',
  export: 'ok',
  ai: 'accent',
  pro_prompt: 'warn',
  no_match: 'danger',
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '–');

/** Consecutive rows of the same chat, in the order the RPC returned them. */
function byChat(rows: AskLogRow[]): AskLogRow[][] {
  const out: AskLogRow[][] = [];
  for (const row of rows) {
    const last = out.at(-1);
    if (last && last[0]?.chat_id === row.chat_id) last.push(row);
    else out.push([row]);
  }
  return out;
}

/**
 * What people ask the Ask chat, and how it answered.
 *
 * The phone masks every exchange before sending it (amounts, names, groups and
 * merchants become placeholders) and sends it only while "Help improve Ask" is
 * on. No account is attached: a chat is a random id minted on the phone. The
 * point of the page is the catalog: which questions fell through to the AI or
 * to nothing at all, and which answers got a thumbs down.
 */
export default async function AskLogPage({
  searchParams,
}: {
  searchParams: Promise<{
    days?: string;
    source?: string;
    intent?: string;
    feedback?: string;
    offset?: string;
  }>;
}) {
  const sp = await searchParams;
  const days = PERIODS.includes(Number(sp.days)) ? Number(sp.days) : 7;
  const source = (ASK_SOURCES as readonly string[]).includes(sp.source ?? '') ? sp.source : '';
  const intent = (sp.intent ?? '').trim().slice(0, 64);
  const feedback = FEEDBACK.includes(sp.feedback ?? '') ? sp.feedback : '';
  const rawOffset = Number(sp.offset ?? 0);
  const offset = Number.isSafeInteger(rawOffset) && rawOffset > 0 ? rawOffset : 0;

  const [summary, page] = await Promise.all([
    askLogSummary(days),
    askLog({
      days,
      source: source || undefined,
      intent: intent || undefined,
      feedback: feedback || undefined,
      limit: PAGE,
      offset,
    }),
  ]);

  const href = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const all = { days, source, intent, feedback, offset: 0, ...over };
    for (const [k, v] of Object.entries(all)) {
      if (v === '' || v === undefined || v === 0 || (k === 'days' && v === 7)) continue;
      p.set(k, String(v));
    }
    const qs = p.toString();
    return qs ? `/ask-log?${qs}` : '/ask-log';
  };

  const src = summary.by_source;
  const onPhone = (src.chip ?? 0) + (src.phone ?? 0) + (src.action ?? 0) + (src.export ?? 0);
  const chats = byChat(page.rows);
  const from = page.total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE, page.total);

  return (
    <main className="page">
      <PageHeader
        eyebrow="Signals"
        title="Ask log"
        actions={
          <span className="row" style={{ gap: '0.75rem' }}>
            <span className="small muted">last {days} days</span>
            <a className="btn btn-quiet btn-sm" href={`/ask-costs?days=${days}`}>
              Usage and cost
            </a>
          </span>
        }
      />

      <Lede>
        Questions people asked Ask and what it answered, masked on the phone before they were sent:
        amounts read [amount], names [person], groups [group] and shops [merchant]. Nothing here
        names the account; a chat is a random id from the phone, and rows go after 12 months. Only
        sent while &ldquo;Help improve Ask&rdquo; is on in the person&rsquo;s privacy settings.
      </Lede>

      <div className="autofit">
        <Tile
          label="Exchanges"
          value={summary.total.toLocaleString('en-IN')}
          sub={`${summary.chats.toLocaleString('en-IN')} chats`}
        />
        <Tile
          label="Answered on phone"
          value={pct(onPhone, summary.total)}
          sub="chip, phone, action or export"
        />
        <Tile label="AI" value={pct(src.ai ?? 0, summary.total)} sub="answered by the model" />
        <Tile
          label="No match"
          value={pct(src.no_match ?? 0, summary.total)}
          sub={`${(src.pro_prompt ?? 0).toLocaleString('en-IN')} hit the Pro prompt`}
        />
        <Tile
          label="Thumbs down"
          value={summary.down.toLocaleString('en-IN')}
          sub={`${summary.up.toLocaleString('en-IN')} up`}
        />
      </div>

      <h2 className="section">Top unanswered questions</h2>
      <Card
        bare
        note={
          <>
            {Icon.info} Source &ldquo;no match&rdquo;: nothing on the phone answered and the AI was
            not used. Grouped case-insensitively on the masked text; the first candidates for a new
            catalog entry.
          </>
        }
      >
        {summary.top_unanswered.length === 0 ? (
          <Empty title="Nothing unanswered" migration={MIGRATION}>
            No unanswered questions in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">Most-asked questions with no answer</caption>
              <thead>
                <tr>
                  <th scope="col">Question</th>
                  <th scope="col" className="n">
                    Times
                  </th>
                  <th scope="col">Last asked</th>
                </tr>
              </thead>
              <tbody>
                {summary.top_unanswered.map((u) => (
                  <tr key={u.question}>
                    <td>{u.question}</td>
                    <td className="n">{u.n.toLocaleString('en-IN')}</td>
                    <td className="muted">{when(u.last_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>

      <h2 className="section">Exchanges</h2>
      <Card bare>
        <form method="get" action="/ask-log" className="form card-body" role="search">
          <label className="field">
            <span className="row" style={{ gap: '0.25rem' }}>
              {Icon.calendar} Period
            </span>
            <select name="days" defaultValue={String(days)}>
              {PERIODS.map((d) => (
                <option key={d} value={d}>
                  {d === 1 ? '1 day' : `${d} days`}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Source</span>
            <select name="source" defaultValue={source}>
              <option value="">All</option>
              {ASK_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Intent</span>
            <select name="intent" defaultValue={intent}>
              <option value="">All</option>
              {intent && !summary.by_intent.some((i) => i.intent === intent) ? (
                <option value={intent}>{intent}</option>
              ) : null}
              {summary.by_intent.map((i) => (
                <option key={i.intent} value={i.intent}>
                  {i.intent} ({i.n})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Feedback</span>
            <select name="feedback" defaultValue={feedback}>
              <option value="">All</option>
              <option value="up">Thumbs up</option>
              <option value="down">Thumbs down</option>
              <option value="none">None given</option>
            </select>
          </label>
          <button type="submit" className="btn">
            Apply
          </button>
        </form>
        {chats.length === 0 ? (
          <Empty title="No exchanges" migration={MIGRATION}>
            Nothing matches in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">
                Ask exchanges grouped by chat, newest chat first
              </caption>
              <thead>
                <tr>
                  <th scope="col">Turn</th>
                  <th scope="col">Question</th>
                  <th scope="col">Intent</th>
                  <th scope="col">Source</th>
                  <th scope="col">Answer</th>
                  <th scope="col">AI reply</th>
                  <th scope="col">Feedback</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Locale</th>
                  <th scope="col">When</th>
                </tr>
              </thead>
              {chats.map((turns) => (
                <tbody key={turns[0]?.chat_id}>
                  <tr>
                    <th scope="rowgroup" colSpan={10} className="small muted">
                      Chat <code>{turns[0]?.chat_id.slice(0, 8)}</code>
                      {turns[0]?.app_version ? ` · v${turns[0].app_version}` : ''}
                    </th>
                  </tr>
                  {turns.map((row) => (
                    <tr key={row.id}>
                      <td className="n">{row.turn}</td>
                      <td>
                        {row.question ?? <span className="muted">{row.chip}</span>}
                        {row.question && row.chip ? (
                          <div className="small muted">chip: {row.chip}</div>
                        ) : null}
                      </td>
                      <td>
                        {row.intent ? (
                          <a href={href({ intent: row.intent })}>
                            <code>{row.intent}</code>
                          </a>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <Badge tone={SOURCE_TONE[row.source] ?? 'neutral'}>
                          {SOURCE_LABEL[row.source] ?? row.source}
                        </Badge>
                      </td>
                      <td className="muted">{row.answer_kind ?? '—'}</td>
                      <td className="small" style={{ maxWidth: '28rem', whiteSpace: 'pre-wrap' }}>
                        {row.ai_reply ?? <span className="muted">—</span>}
                      </td>
                      <td>
                        {row.feedback === 'up' ? (
                          <Badge tone="ok">up</Badge>
                        ) : row.feedback === 'down' ? (
                          <Badge tone="danger">down</Badge>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>{row.plan ?? '—'}</td>
                      <td>{row.locale ?? '—'}</td>
                      <td className="muted">{when(row.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </TableScroll>
        )}
      </Card>

      <nav className="row spread" style={{ marginTop: '1rem' }} aria-label="Pages of exchanges">
        <span className="small muted">
          {from} – {to} of {page.total.toLocaleString('en-IN')}
        </span>
        <span className="row" style={{ gap: '0.5rem' }}>
          {offset > 0 ? (
            <a className="btn btn-quiet btn-sm" href={href({ offset: Math.max(0, offset - PAGE) })}>
              {Icon.arrowLeft}
              <span>Previous</span>
            </a>
          ) : (
            <span className="btn btn-quiet btn-sm" aria-disabled="true">
              {Icon.arrowLeft}
              <span>Previous</span>
            </span>
          )}
          {offset + PAGE < page.total ? (
            <a className="btn btn-quiet btn-sm" href={href({ offset: offset + PAGE })}>
              <span>Next</span>
              {Icon.arrowRight}
            </a>
          ) : (
            <span className="btn btn-quiet btn-sm" aria-disabled="true">
              <span>Next</span>
              {Icon.arrowRight}
            </span>
          )}
        </span>
      </nav>
    </main>
  );
}
