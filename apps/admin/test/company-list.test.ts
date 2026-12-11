import { describe, expect, it } from 'vitest';

import {
  applyStatus,
  companiesCsv,
  pageWindow,
  parseCompanyQuery,
  rpcFilter,
  sortCompanies,
  summarise,
} from '@/lib/company-list';
import type { CompanyFacts } from '@/lib/data';

const row = (over: Partial<CompanyFacts>): CompanyFacts => ({
  id: '00000000-0000-0000-0000-000000000000',
  name: 'Acme',
  created_at: '2026-10-01T00:00:00Z',
  suspended_at: null,
  currency: 'INR',
  owner_name: 'Asha',
  owner_email: 'asha@example.com',
  owner_phone: null,
  owners: 1,
  managers: 0,
  employees: 2,
  vendors: 1,
  last_activity: null,
  entries_30d: 0,
  total_30d: 0,
  open_complaints: 0,
  ...over,
});

describe('parseCompanyQuery', () => {
  it('defaults to last activity, newest first', () => {
    expect(parseCompanyQuery({})).toEqual({
      search: '',
      status: null,
      sort: 'activity',
      dir: 'desc',
    });
  });
  it('drops unknown values and names default to A to Z', () => {
    expect(parseCompanyQuery({ status: 'nope', sort: 'name', search: '  x ' })).toEqual({
      search: 'x',
      status: null,
      sort: 'name',
      dir: 'asc',
    });
  });
});

describe('status', () => {
  it('sends only the filters the RPC knows', () => {
    expect(rpcFilter('active')).toBeNull();
    expect(rpcFilter('blocked')).toBe('blocked');
    expect(rpcFilter('complaints')).toBe('complaints');
  });
  it('active leaves out blocked businesses', () => {
    const rows = [row({ name: 'a' }), row({ name: 'b', suspended_at: '2026-11-01T00:00:00Z' })];
    expect(applyStatus(rows, 'active').map((r) => r.name)).toEqual(['a']);
  });
});

describe('sortCompanies', () => {
  const rows = [
    row({ name: 'b', last_activity: '2026-11-01T00:00:00Z' }),
    row({ name: 'a', last_activity: null }),
    row({ name: 'c', last_activity: '2026-12-01T00:00:00Z' }),
  ];
  it('puts businesses with no activity last either way', () => {
    expect(sortCompanies(rows, 'activity', 'desc').map((r) => r.name)).toEqual(['c', 'b', 'a']);
    expect(sortCompanies(rows, 'activity', 'asc').map((r) => r.name)).toEqual(['b', 'c', 'a']);
  });
  it('does not reorder its input', () => {
    sortCompanies(rows, 'name', 'asc');
    expect(rows.map((r) => r.name)).toEqual(['b', 'a', 'c']);
  });
});

describe('summarise', () => {
  it('counts, and sums money per currency', () => {
    const s = summarise([
      row({ total_30d: '5208500', open_complaints: 2 }),
      row({ total_30d: 6400, suspended_at: '2026-11-01T00:00:00Z' }),
      row({ total_30d: 100, currency: 'AED' }),
    ]);
    expect(s).toMatchObject({ total: 3, active: 2, blocked: 1, openComplaints: 2 });
    expect(s.totals30d).toEqual([
      { currency: 'INR', amount: 5214900n },
      { currency: 'AED', amount: 100n },
    ]);
  });
});

describe('pageWindow', () => {
  it('shows ends and neighbours with gaps', () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(6, 12)).toEqual([1, null, 4, 5, 6, 7, 8, null, 12]);
  });
});

describe('companiesCsv', () => {
  it('writes a header and quoted rows', () => {
    const csv = companiesCsv([row({ name: '=cmd', total_30d: 6400 })]);
    const [head, line] = csv.split('\r\n');
    expect(head).toMatch(/^"Business","Business id","Created"/);
    expect(line).toContain(`"'=cmd"`);
    expect(line).toContain('"Active"');
  });
});
