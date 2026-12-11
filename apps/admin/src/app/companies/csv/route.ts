import { allCompanies } from '@/lib/data';
import {
  applyStatus,
  companiesCsv,
  parseCompanyQuery,
  rpcFilter,
  sortCompanies,
} from '@/lib/company-list';

/**
 * The Businesses list as CSV: every business the page's search and status
 * match, in the page's order. The same metadata the table shows, nothing from
 * inside a business. `allCompanies` re-checks the session, so a pasted link is
 * worthless to whoever finds it.
 */
export async function GET(request: Request) {
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const q = parseCompanyQuery(sp);
  const { rows } = await allCompanies({ search: q.search, filter: rpcFilter(q.status) });
  const csv = companiesCsv(sortCompanies(applyStatus(rows, q.status), q.sort, q.dir));
  const today = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="waves-businesses-${today}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
