import { describe, expect, it } from 'vitest';

import {
  billReminderText,
  billStatus,
  isOverdueBill,
  overdueBills,
  computeDocTotals,
  docTaxLabel,
  docTaxMinor,
  parseTaxBp,
  docNumberLabel,
  docTitle,
  formatQty,
  materialiseCompanyDocs,
  parseQtyMilli,
  unpaidBills,
  unpaidBillsTotal,
  validateDoc,
  validatePayment,
  SyncTable,
  type MirrorState,
  type QueuedMutation,
} from '../src';

const G = 'g1';
const ME = 'm1';
const state = (rows: Record<string, unknown>[]): MirrorState =>
  ({
    tables: { [SyncTable.CompanyDocuments]: Object.fromEntries(rows.map((r) => [r.id, r])) },
    cursors: {},
  }) as unknown as MirrorState;
const q = (seq: number, kind: string, payload: unknown): QueuedMutation =>
  ({ seq, kind, groupId: G, payload, clientCreatedAt: '2026-11-14T00:00:00Z' }) as never;
const opts = { groupId: G, currency: 'INR', viewerMemberId: ME };
const row = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  group_id: G,
  doc_type: 'estimate',
  number: 1,
  customer_name: 'Ravi',
  customer_phone: null,
  doc_date: '2026-11-14',
  items: [{ description: 'Paint', qtyMilli: 2500, rateMinor: 333, amountMinor: 833 }],
  discount_minor: '0',
  total_minor: '833',
  currency: 'INR',
  notes: null,
  status: 'draft',
  payments: [],
  paid_minor: '0',
  created_by: ME,
  deleted_at: null,
  ...over,
});

describe('totals', () => {
  it('qty x rate rounds half up in minor units', () => {
    expect(computeDocTotals([{ qtyMilli: 2500n, rateMinor: 333n }], 0n).totalMinor).toBe(833n);
    expect(computeDocTotals([{ qtyMilli: 1n, rateMinor: 499n }], 0n).totalMinor).toBe(0n);
    expect(computeDocTotals([{ qtyMilli: 1n, rateMinor: 500n }], 0n).totalMinor).toBe(1n);
    // bigint never loses precision, far past 2^53 (the server caps a document at 9e15)
    expect(
      computeDocTotals([{ qtyMilli: 999999999n, rateMinor: 9999999999999n }], 0n).totalMinor,
    ).toBe(9999999989999000000n);
  });
  it('subtracts a discount amount and clamps it', () => {
    const items = [
      { qtyMilli: 2500n, rateMinor: 333n },
      { qtyMilli: 1000n, rateMinor: 10000n },
    ];
    expect(computeDocTotals(items, 100n).totalMinor).toBe(10733n);
    expect(computeDocTotals(items, 10n ** 9n).totalMinor).toBe(0n);
  });
  it('parses quantities', () => {
    expect(parseQtyMilli('2.5')).toBe(2500n);
    expect(parseQtyMilli('3')).toBe(3000n);
    expect(parseQtyMilli('0')).toBeNull();
    expect(parseQtyMilli('1.2345')).toBeNull();
    expect(formatQty(2500n)).toBe('2.5');
    expect(formatQty(3000n)).toBe('3');
  });
  it('validates', () => {
    const item = { description: 'x', qtyMilli: 1000n, rateMinor: 100n };
    expect(validateDoc({ customerName: '', items: [item], discountMinor: 0n })).toBe('name');
    expect(validateDoc({ customerName: 'a', items: [], discountMinor: 0n })).toBe('items');
    expect(validateDoc({ customerName: 'a', items: [item], discountMinor: 100n })).toBe('discount');
    expect(validateDoc({ customerName: 'a', items: [item], discountMinor: 10n }, 91n)).toBe(
      'below_paid',
    );
    expect(validateDoc({ customerName: 'a', items: [item], discountMinor: 10n })).toBeNull();
  });
});

describe('bills', () => {
  it('status follows part payments', () => {
    expect(billStatus(1000n, 0n)).toBe('unpaid');
    expect(billStatus(1000n, 400n)).toBe('part_paid');
    expect(billStatus(1000n, 1000n)).toBe('paid');
    expect(validatePayment(1000n, 400n, 700n)).toBe('over');
    expect(validatePayment(1000n, 400n, 0n)).toBe('amount');
    expect(validatePayment(1000n, 400n, 600n)).toBeNull();
  });
  it('numbers read EST-0001 / BILL-0001', () => {
    expect(docNumberLabel('estimate', 1)).toBe('EST-0001');
    expect(docNumberLabel('bill', 12)).toBe('BILL-0012');
    expect(docTitle('Bill', 'bill', null)).toBe('Bill');
    expect(docTitle('Estimate', 'estimate', 3)).toBe('Estimate EST-0003');
    expect(docNumberLabel('bill', null)).toBe('BILL');
  });
  it('queued save, convert and payments overlay the pulled rows', () => {
    const queue = [
      q(1, 'company_doc.convert', { docId: 'd1', billId: 'b1' }),
      q(2, 'company_doc.payment', {
        docId: 'b1',
        paymentId: 'p1',
        amountMinor: '300',
        paidOn: '2026-11-15',
      }),
      q(3, 'company_doc.payment', {
        docId: 'b1',
        paymentId: 'p1',
        amountMinor: '300',
        paidOn: '2026-11-15',
      }),
    ];
    const docs = materialiseCompanyDocs(state([row()]), queue, opts);
    const bill = docs.find((d) => d.id === 'b1')!;
    expect(bill.docType).toBe('bill');
    expect(bill.paidMinor).toBe(300n);
    expect(bill.status).toBe('part_paid');
    expect(docs.find((d) => d.id === 'd1')!.status).toBe('accepted');
    expect(unpaidBills(docs).map((d) => d.id)).toEqual(['b1']);
    expect(unpaidBillsTotal(docs)).toBe(533n);
  });
  it('a new offline document has no number and is computed locally', () => {
    const docs = materialiseCompanyDocs(
      state([]),
      [
        q(1, 'company_doc.save', {
          docId: 'n1',
          data: {
            docType: 'bill',
            customerName: ' Zed ',
            customerPhone: null,
            docDate: '2026-11-14',
            items: [{ description: 'A', qtyMilli: '2000', rateMinor: '250' }],
            discountMinor: '100',
            notes: null,
          },
        }),
      ],
      opts,
    );
    expect(docs[0]).toMatchObject({
      number: null,
      totalMinor: 400n,
      status: 'unpaid',
      createdBy: ME,
      customerName: 'Zed',
    });
  });
  it('a removed document disappears', () => {
    expect(
      materialiseCompanyDocs(state([row()]), [q(1, 'company_doc.void', { docId: 'd1' })], opts),
    ).toHaveLength(0);
  });
});

describe('client bill due date and reminders', () => {
  const bill = (over: Record<string, unknown> = {}) => ({
    docType: 'bill' as const,
    status: 'unpaid' as const,
    totalMinor: 1000n,
    paidMinor: 0n,
    dueOn: '2027-03-10' as string | null,
    ...over,
  });
  it('a bill is overdue only after its due date, while unpaid', () => {
    expect(isOverdueBill(bill(), '2027-03-10')).toBe(false);
    expect(isOverdueBill(bill(), '2027-03-11')).toBe(true);
    expect(isOverdueBill(bill({ dueOn: null }), '2027-03-11')).toBe(false);
    expect(isOverdueBill(bill({ paidMinor: 1000n, status: 'paid' }), '2027-03-11')).toBe(false);
    expect(isOverdueBill(bill({ docType: 'estimate', status: 'sent' }), '2027-03-11')).toBe(false);
  });
  it('lists overdue bills oldest due date first', () => {
    const list = [
      bill({ dueOn: '2027-03-05' }),
      bill({ dueOn: '2027-03-01' }),
      bill({ dueOn: '2027-04-01' }),
    ];
    expect(overdueBills(list, '2027-03-11').map((d) => d.dueOn)).toEqual([
      '2027-03-01',
      '2027-03-05',
    ]);
  });
  it('reads the due date from the synced row', () => {
    const [synced] = materialiseCompanyDocs(
      state([row({ id: 'b1', doc_type: 'bill', due_on: '2027-03-10' })]),
      [],
      opts,
    );
    expect(synced?.dueOn).toBe('2027-03-10');
  });
  it('says the reminder in every language with every part filled', () => {
    for (const lang of ['en', 'ta', 'hi', 'ar']) {
      const text = billReminderText(lang, {
        customer: 'Ravi',
        billNumber: 'BILL-0007',
        amount: '4,200',
        dueOn: '10 Mar 2027',
        company: 'Balaji Works',
      });
      for (const part of ['Ravi', 'BILL-0007', '4,200', '10 Mar 2027', 'Balaji Works'])
        expect(text).toContain(part);
      expect(text).not.toMatch(/[{}]/);
    }
  });
});

describe('tax line', () => {
  const GST = { label: 'GST', bp: 1800 };
  const items = [{ description: 'Paint', qtyMilli: 1000n, rateMinor: 100000n }];
  it('is charged after the discount and rounds half up', () => {
    expect(computeDocTotals(items, 10000n, GST)).toMatchObject({
      taxMinor: 16200n,
      totalMinor: 106200n,
    });
    expect(docTaxMinor(100n, { label: 'VAT', bp: 250 })).toBe(3n);
    expect(computeDocTotals(items, 0n)).toMatchObject({ taxMinor: 0n, totalMinor: 100000n });
  });
  it('reads and shows a typed rate', () => {
    expect(['18', '2.5', '2,5', '0.01', '100'].map(parseTaxBp)).toEqual([1800, 250, 250, 1, 10000]);
    for (const bad of ['', '0', '100.01', '-1', '1.234', 'abc']) expect(parseTaxBp(bad)).toBeNull();
    expect(docTaxLabel({ label: 'GST', bp: 250 })).toBe('GST 2.5%');
  });
  it('is checked before saving, and counts toward the amount already paid', () => {
    const base = { customerName: 'Ravi', items, discountMinor: 0n };
    expect(validateDoc({ ...base, tax: GST }, 118000n)).toBeNull();
    expect(validateDoc({ ...base, tax: null }, 118000n)).toBe('below_paid');
    expect(validateDoc({ ...base, tax: { label: ' ', bp: 1800 } })).toBe('tax');
    expect(validateDoc({ ...base, tax: { label: 'GST', bp: 0 } })).toBe('tax');
  });
  it('survives an offline edit that does not mention it, and an offline convert', () => {
    const synced = row({ tax_label: 'GST', tax_bp: 1800, tax_minor: '1' });
    const edit = {
      docType: 'estimate',
      customerName: 'Ravi',
      customerPhone: null,
      docDate: '2026-11-14',
      items: [{ description: 'Paint', qtyMilli: '1000', rateMinor: '100000' }],
      discountMinor: '0',
      notes: null,
    };
    const run = (over: Record<string, unknown>) =>
      materialiseCompanyDocs(
        state([synced]),
        [q(1, 'company_doc.save', { docId: 'd1', data: { ...edit, ...over } })],
        opts,
      )[0];
    expect(run({})).toMatchObject({ tax: GST, taxMinor: 18000n, totalMinor: 118000n });
    expect(run({ tax: null })).toMatchObject({ tax: null, taxMinor: 0n, totalMinor: 100000n });
    const converted = materialiseCompanyDocs(
      state([synced]),
      [q(1, 'company_doc.convert', { docId: 'd1', billId: 'b1' })],
      opts,
    ).find((d) => d.id === 'b1');
    expect(converted).toMatchObject({ tax: GST, taxMinor: 1n });
  });
});
