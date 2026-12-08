import { format, money, type CurrencyCode } from '@waves/core';

import { Icon } from '@/components/icons';
import { showTest, TestSwitch } from '@/components/TestSwitch';
import {
  Badge,
  Card,
  Empty,
  Lede,
  PageHeader,
  Stat,
  TableScroll,
  type Tone,
} from '@/components/ui';
import { agentWritesView } from '@/lib/data';

export const dynamic = 'force-dynamic';

const PAGE = 50;
const PERIODS = [7, 30, 90];

function amount(minor: string | null, currency: string | null): string {
  if (minor === null || currency === null) return '—';
  try {
    return format(money(BigInt(minor), currency as CurrencyCode));
  } catch {
    return `${minor} ${currency}`;
  }
}

/** Red for delete, orange for edit, green for add/create/set, grey otherwise. */
function tone(action: string): Tone {
  if (action.endsWith('.delete')) return 'danger';
  if (action.endsWith('.edit')) return 'warn';
  if (/\.(add|create|set)$/.test(action)) return 'ok';
  return 'neutral';
}

const when = (iso: string, withTime = true) =>
  new Date(iso).toLocaleString('en-IN', {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
  });

const short = (id: string) => (id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id);

/**
 * What automated clients have been doing: the audit half of letting an agent
 * post an expense. Read-only, and no account is named — the question here is
 * whether one client misbehaves across many accounts.
 */
export default async function AgentWrites({
  searchParams,
}: {
  searchParams: Promise<{
    test?: string;
    days?: string;
    action?: string;
    client?: string;
    offset?: string;
  }>;
}) {
  const sp = await searchParams;
  const show = showTest(sp.test);
  const days = PERIODS.includes(Number(sp.days)) ? Number(sp.days) : 7;
  const action = (sp.action ?? '').trim();
  const clientId = (sp.client ?? '').trim();
  const rawOffset = Number(sp.offset ?? 0);
  const offset = Number.isSafeInteger(rawOffset) && rawOffset > 0 ? rawOffset : 0;

  const view = await agentWritesView({
    days,
    action: action || undefined,
    clientId: clientId || undefined,
    offset,
    limit: PAGE,
    includeTest: show,
  });

  const href = (over: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const all = { test: show ? 'show' : '', days, action, client: clientId, offset: 0, ...over };
    for (const [k, v] of Object.entries(all)) {
      if (v === '' || v === undefined || v === 0 || (k === 'days' && v === 7)) continue;
      p.set(k, String(v));
    }
    const qs = p.toString();
    return qs ? `/agent-writes?${qs}` : '/agent-writes';
  };

  // Roll the period's rows up per client.
  const byClient = new Map<string, { writes: number; actions: Set<string>; latest: string }>();
  const allActions = new Set<string>();
  for (const row of view.period) {
    allActions.add(row.action);
    const e = byClient.get(row.client_id) ?? {
      writes: 0,
      actions: new Set<string>(),
      latest: row.created_at,
    };
    e.writes += 1;
    e.actions.add(row.action);
    if (row.created_at > e.latest) e.latest = row.created_at;
    byClient.set(row.client_id, e);
  }
  const clients = [...byClient.entries()].sort((a, b) => b[1].writes - a[1].writes);
  const chips = (list: Iterable<string>) =>
    [...list]
      .sort((a, b) => a.localeCompare(b))
      .map((a) => (
        <Badge key={a} tone={tone(a)}>
          {a}
        </Badge>
      ));

  const from = view.total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE, view.total);

  return (
    <main className="page">
      <PageHeader
        eyebrow="Signals"
        title="Agent writes"
        actions={<TestSwitch path="/agent-writes" show={show} />}
      />

      <Lede>
        Every write an outside client made on somebody&rsquo;s ledger, newest first — the audit half
        of letting an agent post an expense. No account is named here: an individual&rsquo;s own
        trail is theirs to read in the app, and the question this page exists to answer is the one
        nobody can answer for themselves, which is whether a single client is misbehaving across
        many accounts at once.
      </Lede>

      <div className="autofit">
        <Stat
          label="Writes (7 days)"
          value={view.week.writes.toLocaleString('en-IN')}
          sub={`from ${view.week.clients.toLocaleString('en-IN')} client${view.week.clients === 1 ? '' : 's'}`}
          icon={Icon.activity}
        />
        <Stat
          label="Clients (7 days)"
          value={view.week.clients.toLocaleString('en-IN')}
          icon={Icon.users}
        />
      </div>

      <h2 className="section">Top clients</h2>
      <Card
        bare
        note={
          <>
            {Icon.info} Client is the OAuth client id of the app an account authorised to act for it
            (for example an AI assistant connected over MCP), read from the token&rsquo;s{' '}
            <code>client_id</code> claim. It names software, not a person; one client can write for
            many accounts. Counted over the selected period ({days} days).
          </>
        }
      >
        {clients.length === 0 ? (
          <Empty
            title="No agent has written anything"
            migration="20260907140000_agent_writes_and_caps"
          >
            Nothing in the last {days} days.
          </Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">Writes grouped by client</caption>
              <thead>
                <tr>
                  <th scope="col">Client</th>
                  <th scope="col" className="n">
                    Writes
                  </th>
                  <th scope="col">Actions</th>
                  <th scope="col">Latest write</th>
                </tr>
              </thead>
              <tbody>
                {clients.map(([id, c]) => (
                  <tr key={id}>
                    <th scope="row">
                      <a href={href({ client: id })} title={id}>
                        <code>{short(id)}</code>
                      </a>
                    </th>
                    <td className="n">{c.writes.toLocaleString('en-IN')}</td>
                    <td>
                      <span className="row" style={{ gap: '0.25rem' }}>
                        {chips(c.actions)}
                      </span>
                    </td>
                    <td className="muted">{when(c.latest, false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>

      <h2 className="section">Every write</h2>
      <Card bare>
        <form method="get" action="/agent-writes" className="form card-body" role="search">
          {show ? <input type="hidden" name="test" value="show" /> : null}
          <label className="field">
            <span className="row" style={{ gap: '0.25rem' }}>
              {Icon.calendar} Period
            </span>
            <select name="days" defaultValue={String(days)}>
              {PERIODS.map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Action</span>
            <select name="action" defaultValue={action}>
              <option value="">All</option>
              {[...allActions]
                .sort((a, b) => a.localeCompare(b))
                .map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
            </select>
          </label>
          <label className="field">
            <span>Client</span>
            <select name="client" defaultValue={clientId}>
              <option value="">All</option>
              {clients.map(([id]) => (
                <option key={id} value={id}>
                  {short(id)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn">
            Apply
          </button>
        </form>
        {view.page.length === 0 ? (
          <Empty title="Nothing recorded" migration="20260907140000_agent_writes_and_caps" />
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">Agent writes, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">When ↓</th>
                  <th scope="col">Client</th>
                  <th scope="col">Action</th>
                  <th scope="col" className="n">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {view.page.map((row) => (
                  <tr key={row.id}>
                    <td className="muted">{when(row.created_at)}</td>
                    <td>
                      <a href={href({ client: row.client_id })}>
                        <code>{row.client_id}</code>
                      </a>
                    </td>
                    <td>
                      <Badge tone={tone(row.action)}>{row.action}</Badge>
                    </td>
                    <td className="n">{amount(row.amount_minor, row.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
      </Card>

      <nav className="row spread" style={{ marginTop: '1rem' }} aria-label="Pages of writes">
        <span className="small muted">
          {from} – {to} of {view.total.toLocaleString('en-IN')}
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
          {offset + PAGE < view.total ? (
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
