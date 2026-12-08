import Link from 'next/link';
import { CsrfField } from '@/components/CsrfField';
import { Icon } from '@/components/icons';
import { Badge, Card, Empty, Field, Lede, PageHeader, TableScroll } from '@/components/ui';
import { listCompanies } from '@/lib/data';
import { companyMoney, companyWhen } from '@/lib/company-format';

export const dynamic = 'force-dynamic';
const PAGE = 25;

type SortKey = 'company' | 'created' | 'activity';
const SORTS: SortKey[] = ['company', 'created', 'activity'];

function pageLink(
  search: string,
  filter: string,
  offset: number,
  sort: SortKey | null = null,
  dir: string = 'asc',
): string {
  const query = new URLSearchParams();
  if (search) query.set('search', search);
  if (filter) query.set('filter', filter);
  if (sort) {
    query.set('sort', sort);
    query.set('dir', dir);
  }
  if (offset) query.set('offset', String(offset));
  return `/companies${query.size ? `?${query}` : ''}`;
}

/** Two-letter tile, coloured from the name so a company keeps its colour. */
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
      style={{
        display: 'inline-grid',
        placeItems: 'center',
        width: '1.9rem',
        height: '1.9rem',
        borderRadius: '0.5rem',
        fontSize: '0.7rem',
        fontWeight: 600,
        flex: 'none',
        background: `hsl(${hue} 45% 28%)`,
        color: `hsl(${hue} 80% 85%)`,
      }}
    >
      {initials || '·'}
    </span>
  );
}

export default async function Companies({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    filter?: string;
    offset?: string;
    sort?: string;
    dir?: string;
  }>;
}) {
  const sp = await searchParams;
  const search = (sp.search ?? '').trim();
  const filter = sp.filter === 'blocked' || sp.filter === 'complaints' ? sp.filter : null;
  const rawOffset = Number(sp.offset ?? 0);
  const offset = Number.isSafeInteger(rawOffset) && rawOffset > 0 ? rawOffset : 0;
  const { total, rows } = await listCompanies({ search, filter, limit: PAGE, offset });
  // The RPC pages server-side (complaints first), so a column sort orders this page only.
  const sort = SORTS.find((k) => k === sp.sort) ?? null;
  const dir = sp.dir === 'desc' ? 'desc' : 'asc';
  if (sort) {
    const val = (r: (typeof rows)[number]) =>
      sort === 'company'
        ? r.name.toLowerCase()
        : ((sort === 'created' ? r.created_at : r.last_activity) ?? '');
    rows.sort(
      (a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * (dir === 'desc' ? -1 : 1),
    );
  }
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE, total);
  return (
    <main className="page">
      <PageHeader
        eyebrow="People"
        title="Businesses"
        actions={<span className="small muted">{total.toLocaleString('en-IN')} businesses</span>}
      />
      <Lede>
        Monitoring shows metadata only. Businesses with open complaints come first. Records require
        a written, logged investigation reason.
      </Lede>
      <Card bare>
        <form method="get" action="/companies" className="form card-body" role="search">
          {/* Navigation only: do not put a session token in the query string. */}
          <fieldset disabled hidden>
            <CsrfField />
          </fieldset>
          <Field label="Business or owner">
            <input
              type="search"
              name="search"
              defaultValue={search}
              placeholder="Name, email or phone"
            />
          </Field>
          <Field label="Show">
            <select name="filter" defaultValue={filter ?? ''}>
              <option value="">All</option>
              <option value="blocked">Blocked</option>
              <option value="complaints">Has complaints</option>
            </select>
          </Field>
          <button className="btn" type="submit">
            {Icon.sliders}
            <span>Filter</span>
          </button>
          {search || filter ? (
            <Link className="btn btn-quiet" href="/companies">
              Clear
            </Link>
          ) : null}
        </form>
      </Card>
      <div className="stack-gap" style={{ marginTop: '1rem' }}>
        <Card bare>
          {rows.length === 0 ? (
            <Empty title="No businesses found">Try another search, or clear the filter.</Empty>
          ) : (
            <TableScroll>
              <table>
                <caption className="sr-only">
                  Businesses {from}–{to} of {total}
                </caption>
                <thead>
                  <tr>
                    {(
                      [
                        ['Business', 'company'],
                        ['Created', 'created'],
                        ['Owner', null],
                        ['O / M / E / V', null],
                        ['Last activity', 'activity'],
                        ['Entries · 30 days', null],
                        ['Total · 30 days', null],
                        ['Open complaints', null],
                        ['Status', null],
                        ['', null],
                      ] as [string, SortKey | null][]
                    ).map(([label, key]) => (
                      <th
                        scope="col"
                        key={label}
                        aria-sort={
                          key && sort === key
                            ? dir === 'desc'
                              ? 'descending'
                              : 'ascending'
                            : undefined
                        }
                      >
                        {key ? (
                          <a
                            href={pageLink(
                              search,
                              filter ?? '',
                              offset,
                              key,
                              sort === key && dir === 'asc' ? 'desc' : 'asc',
                            )}
                          >
                            {label} {sort === key ? (dir === 'desc' ? '↓' : '↑') : '⇕'}
                          </a>
                        ) : label ? (
                          label
                        ) : (
                          <span className="sr-only">Actions</span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">
                        <span className="row" style={{ gap: '0.6rem' }}>
                          <Avatar name={row.name} />
                          <a href={`/companies/${row.id}`}>{row.name}</a>
                        </span>
                      </th>
                      <td>{companyWhen(row.created_at)}</td>
                      <td>
                        <b>{row.owner_name ?? '—'}</b>
                        <div className="muted small">{row.owner_email ?? '—'}</div>
                        <div className="muted small">{row.owner_phone ?? '—'}</div>
                      </td>
                      <td>
                        <span aria-label="Owners / Managers / Employees / Vendors">
                          {row.owners} / {row.managers} / {row.employees} / {row.vendors}
                        </span>
                      </td>
                      <td>{companyWhen(row.last_activity)}</td>
                      <td className="n">{row.entries_30d}</td>
                      <td className="n">{companyMoney(row.total_30d, row.currency)}</td>
                      <td className="n">{row.open_complaints}</td>
                      <td>
                        <Badge tone={row.suspended_at ? 'danger' : 'ok'}>
                          ● {row.suspended_at ? 'Blocked' : 'Active'}
                        </Badge>
                      </td>
                      <td>
                        {/* No per-row actions exist yet; the menu is just the way in. */}
                        <a className="btn btn-quiet btn-sm" href={`/companies/${row.id}`}>
                          Open
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}
        </Card>
      </div>
      <nav className="row spread" style={{ marginTop: '1rem' }} aria-label="Pages of businesses">
        <span className="small muted">
          {from}–{to} of {total.toLocaleString('en-IN')}
        </span>
        <span className="row" style={{ gap: '0.5rem' }}>
          {offset > 0 ? (
            <a
              className="btn btn-quiet btn-sm"
              href={pageLink(search, filter ?? '', Math.max(0, offset - PAGE), sort, dir)}
            >
              {Icon.arrowLeft}
              <span>Previous</span>
            </a>
          ) : (
            <span className="btn btn-quiet btn-sm" aria-disabled="true">
              {Icon.arrowLeft}
              <span>Previous</span>
            </span>
          )}
          {offset + PAGE < total ? (
            <a
              className="btn btn-quiet btn-sm"
              href={pageLink(search, filter ?? '', offset + PAGE, sort, dir)}
            >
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
