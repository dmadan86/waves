// Use-case catalogue verification, area B (core half): vendor views, orders, documents, inquiries,
// statements and dashboard figures (docs/qa/company-usecases-2026-12.md).
import { describe, expect, it } from 'vitest';
import {
  VENDOR_ORDER_UNITS,
  billUpiLink,
  buildImportRows,
  buildVendorStatement,
  companyEntryFromRow,
  companyStatement,
  companySummary,
  dashboardStats,
  deriveMoneyDates,
  filterVendorRows,
  groupFollowUps,
  inVendorPeriod,
  inquiryStatus,
  lineAmount,
  matchColumns,
  orderLineTotal,
  orderTotal,
  paymentOutcome,
  reimbursedOn,
  vendorBalance,
  vendorDashboard,
  vendorOverdue,
  vendorReceiptCount,
  vendorStatus,
  type CompanyEntry,
  type CompanyEntryRow,
  type CompanyInquiry,
  type InquiryDoc,
  type Vendor,
  type VendorLine,
} from '../src';

const today = '2026-12-04';
const vendor = (id: string, name: string, phone: string | null = null): Vendor => ({
  id,
  name,
  phone,
  category: null,
  categories: [],
  addedBy: 'm',
  memberId: null,
  version: 1,
  deleted: false,
});
let n = 0;
const line = (
  vendorId: string,
  kind: VendorLine['kind'],
  amount: number,
  on: string,
  extra: Partial<VendorLine> = {},
): VendorLine => ({
  id: `l${++n}`,
  vendorId,
  kind,
  amount: BigInt(amount),
  occurredOn: on,
  note: null,
  status: 'approved',
  createdBy: 'm',
  fundingManagerId: null,
  receivedAt: null,
  reviewNote: null,
  version: 1,
  createdAt: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}Z`,
  deleted: false,
  ...extra,
});
const ent = (
  row: Partial<CompanyEntryRow> & { entry_kind: string; amount: string | number },
): CompanyEntry =>
  companyEntryFromRow({
    id: `e${++n}`,
    group_id: 'g',
    member_id: 'emp',
    currency: 'INR',
    occurred_on: '2026-11-10',
    status: 'approved',
    created_at: `2026-11-10T00:00:${String(n % 60).padStart(2, '0')}Z`,
    ...row,
  });

describe('vendor balances and dashboard', () => {
  it('C0660 paying the rest settles the vendor', () => {
    const ls = [
      line('a', 'bill', 4200000, '2026-11-01'),
      line('a', 'payment', 2000000, '2026-11-05'),
      line('a', 'payment', 2200000, '2026-11-10'),
    ];
    expect(vendorBalance(ls)).toBe(0n);
    expect(vendorStatus(0n, 0n, 0)).toBe('settled');
    expect(vendorDashboard([vendor('a', 'Balaji')], ls, today).rows[0]!.status).toBe('settled');
  });
  it('C0662 an advance before any bill shows as an advance held (negative balance)', () => {
    expect(vendorBalance([line('a', 'advance', 1000000, '2026-11-01')])).toBe(-1000000n);
  });
  it('C0663 an 8,000 bill after a 10,000 advance leaves 2,000 advance', () => {
    expect(
      vendorBalance([
        line('a', 'advance', 1000000, '2026-11-01'),
        line('a', 'bill', 800000, '2026-11-05'),
      ]),
    ).toBe(-200000n);
  });
  it('C0668 a bill due 20 Dec unpaid on 21 Dec is Overdue; oldest bills settle first', () => {
    const ls = [line('a', 'bill', 100, '2026-12-01', { dueOn: '2026-12-20' })];
    expect(vendorOverdue(ls, '2026-12-20')).toBe(0n);
    expect(vendorOverdue(ls, '2026-12-21')).toBe(100n);
    expect(vendorStatus(100n, 100n, 0)).toBe('overdue');
    const two = [
      line('a', 'bill', 100, '2026-11-01', { dueOn: '2026-11-10' }),
      line('a', 'bill', 200, '2026-11-15', { dueOn: '2026-12-30' }),
      line('a', 'payment', 100, '2026-11-20'),
    ];
    expect(vendorOverdue(two, today)).toBe(0n); // payment cleared the oldest (overdue) bill first
  });
  const vs = [
    vendor('a', 'Asha', '98'),
    vendor('b', 'Bala'),
    vendor('c', 'Chitra'),
    vendor('d', 'Dev'),
  ];
  const ls = [
    line('a', 'bill', 5000, '2026-11-01', { dueOn: '2026-11-20' }), // overdue
    line('b', 'bill', 3000, '2026-12-01', { dueOn: '2026-12-30' }), // to pay
    line('b', 'bill', 700, '2026-12-02', { status: 'pending' }), // to review
    line('c', 'bill', 1000, '2026-11-01'),
    line('c', 'payment', 1000, '2026-12-02'), // settled, receipt this month
    line('d', 'bill', 400, '2026-12-03', { status: 'pending' }),
  ];
  it('C0669 filter chips and counts match the lists', () => {
    const d = vendorDashboard(vs, ls, today);
    expect(d.counts).toMatchObject({
      all: 4,
      toPay: 2,
      settled: 2,
      toReview: 2,
      overdue: 1,
      receipts: 1,
    });
    expect(filterVendorRows(d.rows, 'overdue').map((r) => r.vendor.id)).toEqual(['a']);
    expect(filterVendorRows(d.rows, 'toReview').map((r) => r.vendor.id)).toEqual(['b', 'd']);
    expect(filterVendorRows(d.rows, 'all', '98').map((r) => r.vendor.id)).toEqual(['a']);
  });
  it('C0672 dashboard figures: total to pay, overdue vendors, paid this month, bills to review', () => {
    const d = vendorDashboard(vs, ls, today);
    expect(d.totalToPay).toBe(8000n);
    expect(d.overdueVendors).toBe(1);
    expect(d.paidThisMonth).toBe(1000n);
    expect(d.billsToReview).toBe(2);
  });
  it('C0673 the period switch (month, last month, year, all) follows the dates', () => {
    expect(inVendorPeriod('2026-11-30', 'lastMonth', today)).toBe(true);
    expect(inVendorPeriod('2026-12-01', 'lastMonth', today)).toBe(false);
    expect(inVendorPeriod('2026-01-01', 'year', today)).toBe(true);
    expect(inVendorPeriod('2025-12-31', 'year', today)).toBe(false);
    expect(inVendorPeriod('2001-01-01', 'all', today)).toBe(true);
    expect(vendorDashboard(vs, ls, today, 'lastMonth').receipts).toBe(0);
    expect(vendorDashboard(vs, ls, today, 'all').receipts).toBe(1);
  });
  it('C0701 vendor statement lists all counting lines with a running balance', () => {
    const s = buildVendorStatement([
      line('a', 'bill', 1000, '2026-11-01'),
      line('a', 'payment', 400, '2026-11-05'),
      line('a', 'bill', 500, '2026-11-06', { status: 'pending' }),
      line('a', 'bill', 300, '2026-11-07', { deleted: true }),
    ]);
    expect(s.rows.map((r) => r.balance)).toEqual([1000n, 600n]);
    expect(s.balance).toBe(600n);
  });
  it('C0759 one payment settles the oldest bills first (no pick-a-bill allocation)', () => {
    const ls3 = [
      line('a', 'bill', 100, '2026-10-01', { dueOn: '2026-10-10' }),
      line('a', 'bill', 100, '2026-10-05', { dueOn: '2026-10-15' }),
      line('a', 'bill', 100, '2026-10-09', { dueOn: '2026-10-20' }),
      line('a', 'payment', 250, '2026-11-01'),
    ];
    expect(vendorBalance(ls3)).toBe(50n);
    expect(vendorOverdue(ls3, today)).toBe(50n); // only the newest bill is left, 50 of it
  });
  it('C0785 receipts count for the month ignores bills, voided and pending lines', () => {
    const rs = [
      line('a', 'payment', 1, '2026-12-01'),
      line('a', 'payment', 1, '2026-12-02', { deleted: true }),
      line('a', 'bill', 1, '2026-12-02'),
      line('a', 'payment', 1, '2026-11-02'),
    ];
    expect(vendorReceiptCount(rs, 'month', today)).toBe(1);
    expect(vendorReceiptCount(rs, 'all', today)).toBe(2);
  });
  it('C0786 payment outcome hint: clears the balance or the part that remains', () => {
    expect(paymentOutcome(2200000n, 2200000n)).toEqual({ remaining: 0n, advance: 0n });
    expect(paymentOutcome(4200000n, 2000000n)).toEqual({ remaining: 2200000n, advance: 0n });
    expect(paymentOutcome(2200000n, 3000000n)).toEqual({ remaining: -800000n, advance: 800000n });
  });
  it('C0708 upcoming money dates: next 90 days, overdue first', () => {
    const dates = deriveMoneyDates(
      {
        currency: 'INR',
        vendors: [{ id: 'a', name: 'Asha', memberId: null }],
        vendorLines: [
          {
            id: 'x',
            vendorId: 'a',
            kind: 'bill',
            amount: 5000n,
            occurredOn: '2026-11-20',
            status: 'approved',
            deleted: false,
          },
        ],
        documents: [
          {
            id: 'd1',
            docType: 'bill',
            customerName: 'Rao',
            number: 1,
            docDate: '2027-01-15',
            totalMinor: 1000n,
            paidMinor: 0n,
            currency: 'INR',
            deleted: false,
          },
          {
            id: 'd2',
            docType: 'bill',
            customerName: 'Far',
            number: 2,
            docDate: '2027-06-15',
            totalMinor: 1000n,
            paidMinor: 0n,
            currency: 'INR',
            deleted: false,
          },
        ],
      },
      today,
    );
    expect(dates.map((d) => d.id)).toEqual(['vendor_bill:a', 'customer_bill:d1']);
    expect(dates[0]!.overdue).toBe(true);
    expect(dates[1]!.overdue).toBe(false);
  });
  it('C0881 the upcoming list shows overdue first and nothing paid', () => {
    const dates = deriveMoneyDates(
      {
        currency: 'INR',
        documents: [
          {
            id: 'p',
            docType: 'bill',
            customerName: 'Paid',
            number: 1,
            docDate: '2026-12-10',
            totalMinor: 10n,
            paidMinor: 10n,
            currency: 'INR',
            deleted: false,
          },
          {
            id: 'o',
            docType: 'bill',
            customerName: 'Late',
            number: 2,
            docDate: '2026-11-10',
            totalMinor: 10n,
            paidMinor: 0n,
            currency: 'INR',
            deleted: false,
          },
          {
            id: 's',
            docType: 'bill',
            customerName: 'Soon',
            number: 3,
            docDate: '2026-12-10',
            totalMinor: 10n,
            paidMinor: 0n,
            currency: 'INR',
            deleted: false,
          },
        ],
      },
      today,
    );
    expect(dates.map((d) => d.id)).toEqual(['customer_bill:o', 'customer_bill:s']);
  });
});

describe('vendor orders and import', () => {
  it('C0711 the six order units are exactly bags, pieces, kg, litres, metres, other; totals are exact', () => {
    expect([...VENDOR_ORDER_UNITS]).toEqual(['bags', 'pieces', 'kg', 'litres', 'metres', 'other']);
    expect(orderLineTotal('200', 41000n)).toBe(8200000n); // 200 bags at 410.00
    expect(orderLineTotal('1.5', 100n)).toBe(150n);
    expect(
      orderTotal([
        { qty: '200', unitPrice: 41000n },
        { qty: '0.333', unitPrice: 100n },
      ]),
    ).toBe(8200033n);
  });
  it('C0649 importing 25 vendors: new rows added, repeats flagged duplicate', () => {
    const headers = ['Name', 'Mobile', 'Category'];
    const mapping = matchColumns(headers, 'vendor');
    const rows = Array.from({ length: 25 }, (_, i) => [
      `Vendor ${i}`,
      `98400${String(10000 + i)}`,
      'Materials',
    ]);
    rows.push(['Vendor 3 again', '9840010003', 'Materials']);
    const out = buildImportRows(
      rows,
      rows.map((_, i) => i + 2),
      mapping,
      {
        entity: 'vendor',
        groupId: 'g',
        currency: 'INR',
        dialCode: '+91',
        existing: [{ name: 'Old Vendor', phone: '9840099999' }],
      },
    );
    expect(out.filter((r) => r.status === 'new')).toHaveLength(25);
    expect(out[25]).toMatchObject({ status: 'duplicate', problem: 'duplicate_in_file' });
  });
});

describe('documents, inquiries, clients', () => {
  it('C0795 2.5 x 1,333.33 rounds half up once', () => {
    expect(lineAmount({ qtyMilli: 2500n, rateMinor: 133333n })).toBe(333333n);
  });
  it('C0814 bill UPI link for an INR company with a UPI id; none otherwise', () => {
    const base = {
      vpa: 'acme@upi',
      payeeName: 'Acme',
      totalMinor: 3825000n,
      paidMinor: 1500000n,
      currency: 'INR',
      number: 1,
    };
    expect(billUpiLink(base)).toContain('am=23250.00');
    expect(billUpiLink({ ...base, currency: 'USD' })).toBeNull();
    expect(billUpiLink({ ...base, paidMinor: 3825000n })).toBeNull();
    expect(billUpiLink({ ...base, vpa: 'nonsense' })).toBeNull();
  });
  it('C0829 inquiry status follows linked documents; only rejection is stored', () => {
    const inq: CompanyInquiry = {
      id: 'i',
      clientId: 'c',
      number: 1,
      title: 'k',
      details: null,
      expectedValueMinor: null,
      inquiryDate: '2026-12-01',
      rejectedAt: null,
      rejectReason: null,
      createdBy: 'm',
      createdAt: '',
    };
    const doc = (o: Partial<InquiryDoc>): InquiryDoc => ({
      id: 'd',
      docType: 'estimate',
      status: 'draft',
      docDate: '2026-12-02',
      number: 1,
      totalMinor: 1n,
      paidMinor: 0n,
      convertedTo: null,
      inquiryId: 'i',
      deleted: false,
      ...o,
    });
    expect(inquiryStatus(inq, [])).toBe('open');
    expect(inquiryStatus(inq, [doc({})])).toBe('quoted');
    expect(inquiryStatus(inq, [doc({ status: 'declined' })])).toBe('open');
    expect(inquiryStatus(inq, [doc({ status: 'accepted' })])).toBe('won');
    expect(inquiryStatus(inq, [doc({ docType: 'bill', status: 'unpaid' })])).toBe('won');
    expect(inquiryStatus({ ...inq, rejectedAt: '2026-12-03' }, [doc({ status: 'accepted' })])).toBe(
      'rejected',
    );
  });
  it('C0833 client follow-ups group into Overdue, Today, This week, Later', () => {
    const t = (
      id: string,
      day: string,
      status: 'todo' | 'done' = 'todo',
      clientId: string | null = 'c',
    ) => ({ id, day, dueTime: null, status, clientId });
    const g = groupFollowUps(
      [
        t('1', '2026-12-01'),
        t('2', '2026-12-04'),
        t('3', '2026-12-09'),
        t('4', '2027-01-20'),
        t('5', '2026-12-04', 'done'),
        t('6', '2026-12-04', 'todo', null),
      ],
      today,
    );
    expect([g.overdue, g.today, g.week, g.later].map((a) => a.map((x) => x.id))).toEqual([
      ['1'],
      ['2'],
      ['3'],
      ['4'],
    ]);
  });
});

describe('statements and dashboard figures', () => {
  const range = { from: '2026-11-01', to: '2026-11-30' };
  it('C0846 dashboard: owed and advances out, per the entries', () => {
    const entries = [
      ent({ entry_kind: 'expense', amount: 500000, member_id: 'a' }),
      ent({ entry_kind: 'advance', amount: 300000, member_id: 'b' }),
    ];
    const s = dashboardStats(entries, ['a', 'b'], today);
    expect(s).toMatchObject({ owes: 500000n, advancesOutstanding: 300000n, advanceHolders: 1 });
  });
  it('C0847 payments due counts every person passed in, a departed one included', () => {
    const ids = Array.from({ length: 9 }, (_, i) => `p${i}`);
    const entries = ids.map((id, i) =>
      ent({ entry_kind: 'expense', amount: i === 8 ? 100000 : 400000, member_id: id }),
    );
    expect(dashboardStats(entries, ids, today).owes).toBe(8n * 400000n + 100000n);
  });
  it('C0848 company owes Raju 3,200 and Mani owes the company 1,000: shown apart, never netted', () => {
    const s = companySummary(
      [
        ent({ entry_kind: 'expense', amount: 320000, member_id: 'raju' }),
        ent({ entry_kind: 'advance', amount: 100000, member_id: 'mani' }),
      ],
      range,
    );
    expect(s).toMatchObject({ companyOwes: 320000n, employeesOwe: 100000n });
  });
  const raju = [
    ent({ entry_kind: 'advance', amount: 500000, occurred_on: '2026-10-20' }),
    ent({ entry_kind: 'expense', amount: 120000, occurred_on: '2026-11-02', category: 'fuel' }),
    ent({
      entry_kind: 'allowance',
      amount: 100000,
      occurred_on: '2026-11-04',
      calc_mode: 'days_rate',
      days: '2.5',
      rate_minor: 40000,
    }),
    ent({ entry_kind: 'expense', amount: 99900, occurred_on: '2026-11-07', status: 'submitted' }),
    ent({ entry_kind: 'expense', amount: 77700, occurred_on: '2026-11-08', status: 'rejected' }),
    ent({
      entry_kind: 'expense',
      amount: 55500,
      occurred_on: '2026-11-09',
      deleted_at: '2026-11-09T01:00:00Z',
    }),
  ];
  it('C0849 statement: opening balance, running balance per entry, totals by type, closing', () => {
    const s = companyStatement(raju, { memberId: 'emp', ...range });
    expect(s.opening).toBe(-500000n);
    expect(s.rows.map((r) => r.running)).toEqual([-380000n, -280000n]);
    expect(s.totals).toMatchObject({ expenses: 120000n, allowance: 100000n });
    expect(s.closing).toBe(-280000n);
  });
  it('C0851 pending and rejected claims are listed apart and do not change the balance', () => {
    const s = companyStatement(raju, { memberId: 'emp', ...range });
    expect(s.pending.map((e) => e.amount).sort()).toEqual([77700n, 99900n]);
    expect(s.closing).toBe(-280000n);
  });
  it('C0852 custom range 16 Nov to 15 Dec: the opening balance carries everything before 16 Nov', () => {
    const s = companyStatement(raju, { memberId: 'emp', from: '2026-11-16', to: '2026-12-15' });
    expect(s.opening).toBe(-500000n + 120000n + 100000n);
    expect(s.rows).toHaveLength(0);
  });
  it('C0853 a voided entry is ignored', () => {
    const s = companyStatement(raju, { memberId: 'emp', ...range });
    expect(s.rows.some((r) => r.entry.amount === 55500n)).toBe(false);
    expect(s.pending.some((e) => e.amount === 55500n)).toBe(false);
  });
  it('C0864 wage payment row carries gross, advance cut and net', () => {
    const s = companyStatement(
      [
        ent({
          entry_kind: 'wage_payment',
          amount: 450000,
          gross_minor: 600000,
          recovery_minor: 150000,
          claims_minor: 0,
          occurred_on: '2026-11-15',
        }),
      ],
      { memberId: 'emp', ...range },
    );
    expect(s.totals).toMatchObject({ wageGross: 600000n, wageRecovery: 150000n, wageNet: 450000n });
  });
  it('C0865 a covered claim shows the date it was reimbursed', () => {
    const reimb = ent({
      entry_kind: 'reimbursement',
      amount: 120000,
      occurred_on: '2026-11-20',
      direction: 'company_to_employee',
    });
    const claim = ent({
      entry_kind: 'expense',
      amount: 120000,
      reimbursement_id: reimb.id,
      status: 'reimbursed',
    });
    expect(reimbursedOn(claim, [claim, reimb])).toBe('2026-11-20');
  });
  it('C0869 "Company spent this month" includes company-paid entries', () => {
    const s = dashboardStats(
      [
        ent({
          entry_kind: 'expense',
          amount: 1800000,
          paid_by_company: true,
          occurred_on: '2026-12-02',
        }),
        ent({ entry_kind: 'expense', amount: 100, occurred_on: '2026-12-02' }),
      ],
      ['emp'],
      today,
    );
    expect(s.companySpentThisMonth).toBe(1800000n);
  });
  it('C0870 a rejected claim drops out of "Paid this month"', () => {
    const paid = ent({
      entry_kind: 'reimbursement',
      amount: 1000,
      occurred_on: '2026-12-02',
      direction: 'company_to_employee',
    });
    const rej = ent({
      entry_kind: 'reimbursement',
      amount: 5000,
      occurred_on: '2026-12-02',
      direction: 'company_to_employee',
      status: 'rejected',
    });
    expect(dashboardStats([paid, rej], ['emp'], today).paidThisMonth).toBe(1000n);
  });
  it('C0885 sum of the 30 statements equals the dashboard totals to the last paisa', () => {
    const ids = Array.from({ length: 30 }, (_, i) => `m${i}`);
    const entries: CompanyEntry[] = [];
    ids.forEach((id, i) => {
      entries.push(
        ent({
          entry_kind: 'expense',
          amount: 10007 * (i + 1) + 3,
          member_id: id,
          occurred_on: '2026-11-03',
        }),
      );
      if (i % 3 === 0)
        entries.push(
          ent({
            entry_kind: 'advance',
            amount: 25000 * (i + 1),
            member_id: id,
            occurred_on: '2026-11-01',
          }),
        );
      if (i % 5 === 0)
        entries.push(
          ent({
            entry_kind: 'reimbursement',
            amount: 5000,
            member_id: id,
            occurred_on: '2026-11-20',
            direction: 'company_to_employee',
          }),
        );
    });
    const sum = companySummary(entries, { memberIds: ids, from: '2026-01-01', to: '2026-12-31' });
    const dash = dashboardStats(entries, ids, today);
    expect(sum.companyOwes).toBe(dash.owes);
    expect(sum.employeesOwe).toBeGreaterThan(0n);
  });
});
