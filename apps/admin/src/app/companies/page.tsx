import Link from 'next/link';
import type { ReactNode } from 'react';
import { CsrfField } from '@/components/CsrfField';
import { Icon } from '@/components/icons';
import { SubmitOnChange } from '@/components/SubmitOnChange';
import { Badge, Empty, TableScroll } from '@/components/ui';
import { allCompanies } from '@/lib/data';
import { companyMoney, companyWhen } from '@/lib/company-format';
import {
  applyStatus,
  defaultDir,
  pageWindow,
  parseCompanyQuery,
  rpcFilter,
  SORTS,
  sortCompanies,
  STATUSES,
  summarise,
  type CompanyQuery,
  type CompanySort,
} from '@/lib/company-list';

export const dynamic = 'force-dynamic';
const PAGE = 25;

/** The list URL for a query, with any of it replaced. Defaults are left out. */
function listHref(q: CompanyQuery, change: Partial<CompanyQuery> & { page?: number } = {}) {
  const next = { ...q, ...change };
  const p = new URLSearchParams();
  if (next.search) p.set('search', next.search);
  if (next.status) p.set('status', next.status);
  if (next.sort !== 'activity') p.set('sort', next.sort);
  if (next.dir !== defaultDir(next.sort)) p.set('dir', next.dir);
  if (change.page && change.page > 1) p.set('page', String(change.page));
  return `/companies${p.size ? `?${p}` : ''}`;
}

/** Same query, as the CSV export's URL. */
function csvHref(q: CompanyQuery) {
  const p = new URLSearchParams();
  if (q.search) p.set('search', q.search);
  if (q.status) p.set('status', q.status);
  p.set('sort', q.sort);
  p.set('dir', q.dir);
  return `/companies/csv?${p}`;
}

/** Two-letter tile, coloured from the name so a business keeps its colour. */
function Avatar({ name }: { name: string }) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <span
      aria-hidden
      className="biz-avatar"
      style={{ background: `hsl(${hue} 45% 34%)`, color: `hsl(${hue} 85% 94%)` }}
    >
      {initials || '·'}
    </span>
  );
}

function SummaryTile({
  label,
  value,
  sub,
  icon,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon: ReactNode;
  tone: 'blue' | 'green' | 'amber' | 'purple';
}) {
  return (
    <div className="biz-tile">
      <span className={`biz-tile-icon ${tone}`}>{icon}</span>
      <div>
        <div className="biz-tile-label">{label}</div>
        <div className="biz-tile-value">{value}</div>
        {sub ? <div className="biz-tile-sub">{sub}</div> : null}
      </div>
    </div>
  );
}

const OMEV_HELP =
  'Owners / Managers / Employees / Vendors: current members by role (owner = admin role, ' +
  'employee = member role), and vendors not deleted.';

export default async function Companies({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    status?: string;
    sort?: string;
    dir?: string;
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const q = parseCompanyQuery(sp);
  const filtered = Boolean(q.search || q.status);

  // The tiles describe every business; the table, only the ones the toolbar picks.
  const [everyone, matched] = await Promise.all([
    allCompanies({ search: '', filter: null }),
    filtered ? allCompanies({ search: q.search, filter: rpcFilter(q.status) }) : null,
  ]);
  const summary = summarise(everyone.rows);
  const list = sortCompanies(applyStatus((matched ?? everyone).rows, q.status), q.sort, q.dir);
  const complete = everyone.complete && (matched?.complete ?? true);

  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const rawPage = Number(sp.page ?? 1);
  const page = Number.isSafeInteger(rawPage) ? Math.min(Math.max(rawPage, 1), pages) : 1;
  const rows = list.slice((page - 1) * PAGE, page * PAGE);
  const from = list.length === 0 ? 0 : (page - 1) * PAGE + 1;
  const to = Math.min(page * PAGE, list.length);

  const [firstTotal, ...otherTotals] = summary.totals30d;

  /** A header that sorts its column; a second click turns the order round. */
  function sortHeader(label: string, sort: CompanySort) {
    const on = q.sort === sort;
    const dir = on ? (q.dir === 'desc' ? 'asc' : 'desc') : defaultDir(sort);
    return (
      <th scope="col" aria-sort={on ? (q.dir === 'desc' ? 'descending' : 'ascending') : undefined}>
        <a className="biz-sort" href={listHref(q, { sort, dir })}>
          {label}
          <span aria-hidden>{on ? (q.dir === 'desc' ? '↓' : '↑') : '⇅'}</span>
        </a>
      </th>
    );
  }

  return (
    <main className="page biz">
      <header className="biz-head">
        <div>
          <h1>Businesses</h1>
          <p>Manage businesses, owners and activity in one place.</p>
        </div>
        <div className="biz-actions">
          {/* Every row the toolbar matches, in the table's order, not only this page. */}
          <a className="btn btn-quiet" href={csvHref(q)} download>
            {Icon.download}
            <span>Export</span>
          </a>
        </div>
      </header>

      <section aria-label="Summary" className="biz-tiles">
        <SummaryTile
          label="Total businesses"
          value={summary.total.toLocaleString('en-IN')}
          icon={Icon.cube}
          tone="blue"
        />
        <SummaryTile
          label="Active"
          value={summary.active.toLocaleString('en-IN')}
          sub={summary.blocked ? `${summary.blocked.toLocaleString('en-IN')} blocked` : undefined}
          icon={Icon.check}
          tone="green"
        />
        <SummaryTile
          label="Open complaints"
          value={
            summary.openComplaints > 0 ? (
              <a href={listHref(q, { status: 'complaints', page: 1 })}>
                {summary.openComplaints.toLocaleString('en-IN')}
              </a>
            ) : (
              '0'
            )
          }
          icon={Icon.folder}
          tone="amber"
        />
        <SummaryTile
          label="Total (30 days)"
          value={firstTotal ? companyMoney(String(firstTotal.amount), firstTotal.currency) : '—'}
          sub={
            otherTotals.length
              ? otherTotals.map((t) => companyMoney(String(t.amount), t.currency)).join(' · ')
              : undefined
          }
          icon={Icon.barChart}
          tone="purple"
        />
      </section>

      <form method="get" action="/companies" className="biz-toolbar" role="search">
        {/* Navigation only: do not put a session token in the query string. */}
        <fieldset disabled hidden>
          <CsrfField />
        </fieldset>
        <label className="biz-search">
          <span className="sr-only">Search businesses</span>
          {Icon.search}
          <input
            type="search"
            name="search"
            defaultValue={q.search}
            placeholder="Search business, owner, email or phone…"
          />
        </label>
        <SubmitOnChange name="status" label="Status" defaultValue={q.status ?? ''}>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </SubmitOnChange>
        <SubmitOnChange name="sort" label="Sort by" defaultValue={q.sort}>
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </SubmitOnChange>
        <button className="btn btn-soft" type="submit">
          {Icon.sliders}
          <span>Filters</span>
        </button>
        {filtered ? (
          <Link className="btn btn-quiet" href="/companies">
            Clear
          </Link>
        ) : null}
      </form>

      <section className="card biz-table">
        {rows.length === 0 ? (
          <Empty title="No businesses found">Try another search, or clear the filter.</Empty>
        ) : (
          <TableScroll>
            <table>
              <caption className="sr-only">
                Businesses {from}–{to} of {list.length}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Business</th>
                  {sortHeader('Created', 'created')}
                  <th scope="col">Owner</th>
                  <th scope="col">
                    <span className="biz-tip" tabIndex={0} data-tip={OMEV_HELP}>
                      O / M / E / V {Icon.info}
                      <span className="sr-only">{OMEV_HELP}</span>
                    </span>
                  </th>
                  {sortHeader('Last activity', 'activity')}
                  <th scope="col" className="n">
                    Entries (30d)
                  </th>
                  <th scope="col" className="n">
                    Total (30d)
                  </th>
                  <th scope="col" className="n">
                    Complaints
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const contact = row.owner_email ?? row.owner_phone;
                  return (
                    <tr key={row.id}>
                      <th scope="row">
                        <span className="biz-name">
                          <Avatar name={row.name} />
                          <a href={`/companies/${row.id}`}>{row.name}</a>
                        </span>
                      </th>
                      <td>{companyWhen(row.created_at)}</td>
                      <td>
                        <span className="row-title">{row.owner_name ?? '—'}</span>
                        <span className="row-sub">{contact ?? '—'}</span>
                      </td>
                      <td>
                        <span
                          aria-label={`${row.owners} owners, ${row.managers} managers, ${row.employees} employees, ${row.vendors} vendors`}
                        >
                          {row.owners} / {row.managers} / {row.employees} / {row.vendors}
                        </span>
                      </td>
                      <td>{companyWhen(row.last_activity)}</td>
                      <td className="n">{row.entries_30d}</td>
                      <td className="n">{companyMoney(row.total_30d, row.currency)}</td>
                      <td className="n">{row.open_complaints}</td>
                      <td>
                        <Badge tone={row.suspended_at ? 'danger' : 'ok'}>
                          <span className={`biz-dot ${row.suspended_at ? 'off' : 'on'}`} />
                          {row.suspended_at ? 'Blocked' : 'Active'}
                        </Badge>
                      </td>
                      <td>
                        <details className="biz-menu">
                          <summary aria-label={`Actions for ${row.name}`}>
                            {Icon.moreVertical}
                          </summary>
                          <div className="biz-menu-list">
                            <a href={`/companies/${row.id}`}>Open business</a>
                            {contact ? (
                              <a href={listHref(q, { search: contact, status: null, page: 1 })}>
                                This owner&rsquo;s businesses
                              </a>
                            ) : null}
                          </div>
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>

      <nav className="biz-pager" aria-label="Pages of businesses">
        <span className="small muted">
          {from} – {to} of {list.length.toLocaleString('en-IN')}
          {complete ? '' : ' (list cut short; narrow the search)'}
        </span>
        <span className="row" style={{ gap: '0.5rem' }}>
          {page > 1 ? (
            <a className="btn btn-quiet btn-sm" href={listHref(q, { page: page - 1 })}>
              {Icon.arrowLeft}
              <span>Previous</span>
            </a>
          ) : (
            <span className="btn btn-quiet btn-sm" aria-disabled="true">
              {Icon.arrowLeft}
              <span>Previous</span>
            </span>
          )}
          {pageWindow(page, pages).map((p, i) =>
            p === null ? (
              <span key={`gap-${i}`} className="muted" aria-hidden>
                …
              </span>
            ) : (
              <a
                key={p}
                className={`biz-page${p === page ? ' on' : ''}`}
                href={listHref(q, { page: p })}
                aria-current={p === page ? 'page' : undefined}
                aria-label={`Page ${p}`}
              >
                {p}
              </a>
            ),
          )}
          {page < pages ? (
            <a className="btn btn-quiet btn-sm" href={listHref(q, { page: page + 1 })}>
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

      <p className="small muted biz-note">
        Monitoring shows metadata only. Opening a business&rsquo;s records needs a written, logged
        reason.
      </p>
    </main>
  );
}
