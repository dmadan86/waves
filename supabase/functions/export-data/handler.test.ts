import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleExportData } from './handler.ts';

function query(data: unknown, error: unknown = null) {
  const q: Record<string, unknown> = {};
  let columns = '*';
  const result = () => {
    const project = (row: Record<string, unknown>) =>
      columns === '*' || columns.includes('(')
        ? row
        : Object.fromEntries(
            columns
              .split(',')
              .map((key) => key.trim())
              .filter((key) => key in row)
              .map((key) => [key, row[key]]),
          );
    return {
      data: Array.isArray(data)
        ? data.map(project)
        : data
          ? project(data as Record<string, unknown>)
          : data,
      error,
    };
  };
  q.select = (value: string) => {
    columns = value;
    return q;
  };
  q.eq = () => q;
  q.single = () => Promise.resolve(result());
  q.then = (resolve: (value: unknown) => void) => Promise.resolve(result()).then(resolve);
  return q;
}
function setup(
  options: {
    failEntries?: boolean;
    member?: boolean;
    twoStep?: boolean;
    category?: string;
    approved?: boolean;
    paidByCompany?: boolean;
  } = {},
) {
  const group = {
    id: 'company',
    type: 'company',
    name: 'Office',
    default_currency: 'INR',
    company_tags: [{ key: 'cement-bags', label: 'Cement sacks' }],
    company_industry: 'construction',
    company_default_daily_rate_minor: '55555',
  };
  const ledger = {
    id: 'entry-a',
    group_id: 'company',
    member_id: options.paidByCompany ? null : 'employee-a',
    paid_by_company: options.paidByCompany === true,
    entry_kind: 'expense',
    category: options.category ?? 'fuel',
    project_id: 'site-a',
    gross_minor: '900',
    claims_minor: '100',
    amount: '123',
    currency: 'INR',
    occurred_on: '2026-11-05',
    status: options.approved ? 'approved' : 'submitted',
    note: '=unsafe',
    review_note: 'Check dates',
    version: 1,
    vendor: '=Private, Shop',
    gstin: '27AAPFU0939F1ZV',
    invoice_no: 'INV-7',
    gst_rate_bps: 1800,
    gst_amount_minor: '19',
    distance_km: '1.25',
    distance_unit: 'mi',
    from_text: 'From A',
    to_text: 'To B',
    rate_minor: '3',
    calc_mode: 'distance_rate',
    reimbursement_id: 'covering-entry',
    reimbursement_details: { requestHash: 'test-hash', payoutMinor: '123' },
    storage_path: 'secret/key.jpg',
    preview: 'secret-preview',
  };
  const caller = {
    auth: { getUser: async () => ({ data: { user: { id: 'a' } }, error: null }) },
    rpc: vi.fn((name: string) =>
      name === 'waves_my_profile'
        ? query({ id: 'a', display_name: 'Employee A' })
        : name === 'waves_two_step_ok'
          ? Promise.resolve({ data: options.twoStep !== false, error: null })
          : Promise.resolve({ data: options.member === false ? null : 'employee-a', error: null }),
    ),
    from: vi.fn((table: string) =>
      table === 'groups'
        ? query(group)
        : table === 'groups_for_me' // the default wage does not apply to this person
          ? query({ ...group, company_default_daily_rate_minor: null })
          : table === 'company_entries'
            ? query([ledger], options.failEntries ? { message: 'database unavailable' } : null)
            : table === 'company_vendors'
              ? query([{ id: 'vendor-a', name: 'Ravi Traders' }])
              : table === 'company_vendor_entries'
                ? query([
                    {
                      id: 've-1',
                      vendor_id: 'vendor-a',
                      kind: 'bill',
                      amount: '555',
                      occurred_on: '2026-11-06',
                      status: 'approved',
                      version: 1,
                      project_id: 'site-b',
                      funding_manager_id: 'employee-a',
                      deleted_at: null,
                    },
                    {
                      id: 've-2',
                      vendor_id: 'vendor-a',
                      kind: 'advance',
                      amount: '777',
                      occurred_on: '2026-11-07',
                      status: 'approved',
                      version: 1,
                      method: 'bank',
                      deleted_at: null,
                    },
                  ])
                : query([{ id: 'employee-a', profile: { display_name: 'Employee A' } }]),
    ),
  };
  const service = { from: vi.fn(() => query([])) };
  const deps = {
    asCaller: () => caller,
    asService: () => service,
    enforceRateLimit: vi.fn(async () => {}),
  } as never;
  const request = (format: string) =>
    new Request('https://example.test/export-data', {
      method: 'POST',
      body: JSON.stringify({ groupId: 'company', format }),
    });
  return { caller, service, deps, request };
}
describe('caller-visible company exports', () => {
  it.each(['json', 'csv'])(
    'exports only caller ledger fields without image metadata (%s)',
    async (format) => {
      const t = setup();
      const response = await handleExportData(t.request(format), t.deps);
      expect(response.status).toBe(200);
      const { content } = await response.json();
      expect(content).toContain('123');
      expect(content).toContain('Check dates');
      for (const value of [
        '27AAPFU0939F1ZV',
        'INV-7',
        '1800',
        '1.25',
        'From A',
        'To B',
        'covering-entry',
        'test-hash',
      ])
        expect(content).toContain(value);
      expect(content).toMatch(/1\.25"?,"?mi\b|"distance_unit": ?"mi"/);
      if (format === 'json')
        expect(JSON.parse(content).groups[0].companyEntries[0]).toMatchObject({
          vendor: '=Private, Shop',
          gst_amount_minor: '19',
          rate_minor: '3',
        });
      else {
        expect(content).toContain("'=Private, Shop");
        expect(content.split('\n')[0]).toContain('reimbursement_details');
      }
      expect(content).not.toContain('secret/key');
      expect(content).not.toContain('secret-preview');
      expect(t.caller.from).toHaveBeenCalledWith('company_entries');
      expect(t.service.from).not.toHaveBeenCalledWith('company_entries');
      if (format === 'json') expect(JSON.parse(content).groups[0].companyEntries).toHaveLength(1);
      else expect(content).toContain("'=unsafe");
    },
  );
  it('fails the entire export on a ledger read failure', async () => {
    const t = setup({ failEntries: true });
    expect((await handleExportData(t.request('json'), t.deps)).status).toBe(500);
  });
  it('refuses a former member before reading ledger data', async () => {
    const t = setup({ member: false });
    expect((await handleExportData(t.request('json'), t.deps)).status).toBe(403);
    expect(t.caller.from).not.toHaveBeenCalledWith('company_entries');
  });
  it('refuses a company that requires two-step before any service-role read', async () => {
    const t = setup({ twoStep: false });
    const response = await handleExportData(t.request('json'), t.deps);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'TWO_STEP_REQUIRED' });
    expect(t.caller.from).not.toHaveBeenCalledWith('company_entries');
  });
});

it.each(['json', 'csv', 'pdf'])('exports custom category keys and labels (%s)', async (format) => {
  const t = setup({ category: 'cement-bags', approved: true });
  const response = await handleExportData(t.request(format), t.deps);
  expect(response.status).toBe(200);
  const body = await response.json();
  const content = format === 'pdf' ? atob(body.content) : body.content;
  expect(content).toContain('cement-bags');
  expect(content).toContain('Cement sacks');
  if (format === 'json') expect(JSON.parse(content).groups[0].group.company_tags).toHaveLength(1);
  if (format === 'pdf') {
    expect(content).toContain('Expense total:');
    expect(content).toContain('1.23');
  }
  expect(t.service.from).not.toHaveBeenCalledWith('company_entries');
});
it('exports a queued key without any stored tag label', async () => {
  const t = setup({ category: 'offline-new-key' });
  const response = await handleExportData(t.request('csv'), t.deps);
  expect((await response.json()).content).toContain('offline-new-key');
});
it('marks a company-paid entry as paid by the Business with no employee', async () => {
  const t = setup({ approved: true, paidByCompany: true });
  const csv = (await (await handleExportData(t.request('csv'), t.deps)).json()).content as string;
  const row = csv.split('\n').find((line) => line.includes('company_expense')) ?? '';
  expect(row).toContain(',Business,');
  expect(row).not.toContain('unknown');
  const pdf = atob((await (await handleExportData(t.request('pdf'), t.deps)).json()).content);
  expect(pdf).toContain('Paid by: Business');
});
it('exports the vendor ledger with a Vendor column, read as the caller', async () => {
  const t = setup({ approved: true });
  const csv = (await (await handleExportData(t.request('csv'), t.deps)).json()).content as string;
  const row = csv.split('\n').find((line) => line.includes('company_vendor_bill')) ?? '';
  expect(row).toContain('Ravi Traders');
  expect(row).toContain('555');
  const json = JSON.parse(
    (await (await handleExportData(t.request('json'), t.deps)).json()).content,
  );
  expect(json.groups[0].companyVendorEntries).toHaveLength(2);
  expect(t.service.from).not.toHaveBeenCalledWith('company_vendor_entries');
  const pdf = atob((await (await handleExportData(t.request('pdf'), t.deps)).json()).content);
  expect(pdf).toContain('Vendor: Ravi Traders');
});
it('says how a vendor was paid in Waves Business, and leaves the personal export as it was', async () => {
  const t = setup();
  const file = async (format: string, schema?: string) => {
    const response = await handleExportData(t.request(format), {
      ...(t.deps as object),
      schema,
    } as never);
    return (await response.json()).content as string;
  };
  const csv = (await file('csv', 'business')).split('\n');
  expect(csv[0]).toMatch(/,payment_method$/);
  expect(csv.find((line) => line.includes('company_vendor_advance'))).toMatch(/,bank$/);
  expect(csv.find((line) => line.includes('company_vendor_bill'))).toMatch(/,$/);
  expect(
    new Set(csv.map((line) => line.replace(/"(?:[^"]|"")*"/g, '').split(',').length)).size,
  ).toBe(1);
  const [bill, advance] = JSON.parse(await file('json', 'business')).groups[0].companyVendorEntries;
  expect([bill.method, advance.method]).toEqual([undefined, 'bank']);
  expect(atob(await file('pdf', 'business'))).toContain('advance  7.77 INR  bank');

  expect((await file('csv')).split('\n')[0]).not.toContain('payment_method');
  expect(await file('json')).not.toContain('"method"');
  expect(atob(await file('pdf'))).not.toContain('bank');
});
it('names the site of every line in Waves Business, and leaves the personal export as it was', async () => {
  const t = setup();
  const file = async (format: string, schema?: string) =>
    (
      await (
        await handleExportData(t.request(format), { ...(t.deps as object), schema } as never)
      ).json()
    ).content as string;
  const cell = (csv: string, type: string, column: string) => {
    const [head, ...lines] = csv
      .split('\n')
      .map((line) => line.replace(/"(?:[^"]|"")*"/g, 'quoted').split(','));
    return lines.find((line) => line[1] === type)?.[head!.indexOf(column)];
  };
  const csv = await file('csv', 'business');
  expect(cell(csv, 'company_expense', 'project_id')).toBe('site-a');
  expect(cell(csv, 'company_expense', 'gross_minor')).toBe('900');
  expect(cell(csv, 'company_expense', 'claims_minor')).toBe('100');
  expect(cell(csv, 'company_vendor_bill', 'project_id')).toBe('site-b');
  expect(cell(csv, 'company_vendor_bill', 'funding_manager')).toBe('Employee A');
  expect(cell(csv, 'company_vendor_bill', 'recovery_minor')).toBe('');
  expect(cell(csv, 'company_vendor_advance', 'project_id')).toBe('');
  const [group] = JSON.parse(await file('json', 'business')).groups;
  expect(group.companyEntries[0].project_id).toBe('site-a');
  expect(group.companyVendorEntries[0].project_id).toBe('site-b');

  for (const format of ['csv', 'json']) expect(await file(format)).not.toMatch(/site-[ab]/);
});
describe('the day on an export', () => {
  afterEach(() => vi.useRealTimers());
  const named = async (schema: string | undefined, now: string, localDay?: string) => {
    vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
    const t = setup();
    const file = async (format: string) => {
      const body = { ...(await t.request(format).json()), ...(localDay && { localDay }) };
      const response = await handleExportData(
        new Request('http://x', { method: 'POST', body: JSON.stringify(body) }),
        { ...(t.deps as object), schema } as never,
      );
      return (await response.json()) as { filename: string; content: string };
    };
    const pdf = await file('pdf');
    return {
      names: [(await file('json')).filename, (await file('csv')).filename, pdf.filename].map((n) =>
        n.replace(/^waves-export-|\.\w+$/g, ''),
      ),
      exported: /Exported (\d{4}-\d\d-\d\d)/.exec(atob(pdf.content))?.[1],
    };
  };
  const all = (day: string) => ({ names: [day, day, day], exported: day });
  const INDIA_0400 = '2026-12-28T22:30:00Z';
  const NEW_YORK_2200 = '2026-12-30T03:00:00Z';

  it("is the person's own in Waves Business", async () => {
    expect(await named('business', INDIA_0400, '2026-12-29')).toEqual(all('2026-12-29'));
    expect(await named('business', NEW_YORK_2200, '2026-12-29')).toEqual(all('2026-12-29'));
  });
  it('is the day of the server without one, or with one that cannot be today', async () => {
    expect(await named('business', INDIA_0400)).toEqual(all('2026-12-28'));
    expect(await named('business', INDIA_0400, '2020-01-01')).toEqual(all('2026-12-28'));
    expect(await named('business', INDIA_0400, '../../x')).toEqual(all('2026-12-28'));
  });
  it('is unchanged in personal Waves', async () => {
    expect(await named(undefined, INDIA_0400, '2026-12-29')).toEqual(all('2026-12-28'));
  });
});
it('exports the company row as the person may see it in Waves Business', async () => {
  const t = setup();
  const exported = async (deps: object) => {
    const response = await handleExportData(t.request('json'), deps as never);
    expect(response.status).toBe(200);
    return JSON.parse((await response.json()).content).groups[0].group;
  };
  expect(await exported({ ...(t.deps as object), schema: 'business' })).toMatchObject({
    name: 'Office',
    company_default_daily_rate_minor: null,
  });
  expect((await exported(t.deps)).company_default_daily_rate_minor).toBe('55555');
});
