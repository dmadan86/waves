import { cell } from './csv';
import { companyMoney } from './company-format';
import type { CompanyFacts, CompanyFilter } from './data';

/**
 * The Businesses list: the filter, sort and summary the page and its CSV
 * share.
 *
 * `waves_admin_companies` pages server-side and always orders by open
 * complaints, then newest. The page wants a real sort across every business,
 * so it reads all of them (see `allCompanies`) and sorts and pages here.
 * Pure functions only, so the tests can run them without a database.
 */

export type CompanyStatus = 'active' | 'blocked' | 'complaints';
export const STATUSES: { value: CompanyStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'complaints', label: 'Has complaints' },
];

export type CompanySort = 'activity' | 'created' | 'name' | 'complaints';
export const SORTS: { value: CompanySort; label: string }[] = [
  { value: 'activity', label: 'Last activity' },
  { value: 'created', label: 'Created' },
  { value: 'name', label: 'Name' },
  { value: 'complaints', label: 'Open complaints' },
];
export type SortDir = 'asc' | 'desc';

export interface CompanyQuery {
  search: string;
  status: CompanyStatus | null;
  sort: CompanySort;
  dir: SortDir;
}

/** The direction a sort reads best in when nobody has picked one. */
export const defaultDir = (sort: CompanySort): SortDir => (sort === 'name' ? 'asc' : 'desc');

export function parseCompanyQuery(sp: {
  search?: string;
  status?: string;
  sort?: string;
  dir?: string;
}): CompanyQuery {
  const status = STATUSES.find((s) => s.value && s.value === sp.status)?.value || null;
  const sort = SORTS.find((s) => s.value === sp.sort)?.value ?? 'activity';
  const dir = sp.dir === 'asc' || sp.dir === 'desc' ? sp.dir : defaultDir(sort);
  return { search: (sp.search ?? '').trim().slice(0, 200), status, sort, dir };
}

/** The RPC filters blocked and complaints itself; "active" is everything not blocked. */
export function rpcFilter(status: CompanyStatus | null): CompanyFilter {
  return status === 'blocked' || status === 'complaints' ? status : null;
}

export function applyStatus(rows: CompanyFacts[], status: CompanyStatus | null): CompanyFacts[] {
  return status === 'active' ? rows.filter((r) => !r.suspended_at) : rows;
}

/** A copy, sorted. Rows with no value (never active) sink, whichever way the sort runs. */
export function sortCompanies(rows: CompanyFacts[], sort: CompanySort, dir: SortDir) {
  const key = (r: CompanyFacts): string | number | null =>
    sort === 'name'
      ? r.name.toLocaleLowerCase('en')
      : sort === 'created'
        ? r.created_at
        : sort === 'complaints'
          ? Number(r.open_complaints)
          : r.last_activity;
  const sign = dir === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    if (x === y) return a.name.localeCompare(b.name, 'en');
    if (x === null) return 1;
    if (y === null) return -1;
    return (x < y ? -1 : 1) * sign;
  });
}

export interface CompanySummary {
  total: number;
  active: number;
  blocked: number;
  openComplaints: number;
  /** Sum of entry amounts in the last 30 days, per currency, in minor units. */
  totals30d: { currency: string; amount: bigint }[];
}

/** Money is summed per currency: adding rupees to dirhams is not a number. */
export function summarise(rows: CompanyFacts[]): CompanySummary {
  const byCurrency = new Map<string, bigint>();
  let blocked = 0;
  let openComplaints = 0;
  for (const r of rows) {
    if (r.suspended_at) blocked += 1;
    openComplaints += Number(r.open_complaints) || 0;
    const amount = BigInt(r.total_30d ?? 0);
    byCurrency.set(r.currency, (byCurrency.get(r.currency) ?? 0n) + amount);
  }
  const totals30d = [...byCurrency]
    .map(([currency, amount]) => ({ currency, amount }))
    .sort((a, b) => (a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1));
  return { total: rows.length, active: rows.length - blocked, blocked, openComplaints, totals30d };
}

/** Page numbers to show: always the first and last, and two either side of the current one. */
export function pageWindow(current: number, count: number): (number | null)[] {
  const out: (number | null)[] = [];
  for (let p = 1; p <= count; p++) {
    if (p === 1 || p === count || Math.abs(p - current) <= 2) out.push(p);
    else if (out[out.length - 1] !== null) out.push(null);
  }
  return out;
}

const COLUMNS: [string, (r: CompanyFacts) => unknown][] = [
  ['Business', (r) => r.name],
  ['Business id', (r) => r.id],
  ['Created', (r) => r.created_at],
  ['Owner', (r) => r.owner_name],
  ['Owner email', (r) => r.owner_email],
  ['Owner phone', (r) => r.owner_phone],
  ['Owners', (r) => r.owners],
  ['Managers', (r) => r.managers],
  ['Employees', (r) => r.employees],
  ['Vendors', (r) => r.vendors],
  ['Last activity', (r) => r.last_activity],
  ['Entries (30 days)', (r) => r.entries_30d],
  ['Total (30 days)', (r) => companyMoney(r.total_30d, r.currency)],
  ['Currency', (r) => r.currency],
  ['Open complaints', (r) => r.open_complaints],
  ['Status', (r) => (r.suspended_at ? 'Blocked' : 'Active')],
];

export function companiesCsv(rows: CompanyFacts[]): string {
  const lines = [COLUMNS.map(([name]) => cell(name)).join(',')];
  for (const r of rows) lines.push(COLUMNS.map(([, get]) => cell(get(r))).join(','));
  return lines.join('\r\n') + '\r\n';
}
