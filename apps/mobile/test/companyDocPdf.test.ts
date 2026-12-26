import { describe, expect, it } from 'vitest';
import { format, money, type MirrorCompanyDoc } from '@waves/core';
import { renderCompanyDocHtml, type CompanyDocPdfLabels } from '../src/lib/companyDocPdf';

const labels: CompanyDocPdfLabels = {
  estimate: 'Estimate',
  bill: 'Bill',
  date: 'Date',
  billTo: 'Bill to',
  estimateFor: 'Estimate for',
  description: 'Description',
  qty: 'Qty',
  rate: 'Rate',
  amount: 'Amount',
  subtotal: 'Subtotal',
  discount: 'Discount',
  total: 'Total',
  payments: 'Payments received',
  amountLeft: 'Balance due',
  notes: 'Notes',
  footer: 'This is not a tax invoice.',
  taxNumber: 'GSTIN',
};
const doc: MirrorCompanyDoc = {
  id: 'doc',
  groupId: 'group',
  docType: 'estimate',
  number: 1,
  customerName: '<script>alert("x")</script>',
  customerPhone: '<phone>',
  docDate: '2026-10-30',
  items: [
    {
      description: '<script>item</script>',
      qtyMilli: 1500n,
      rateMinor: 10000n,
      amountMinor: 15000n,
    },
  ],
  discountMinor: 0n,
  totalMinor: 15000n,
  currency: 'INR',
  notes: '<script>note</script>',
  status: 'draft',
  payments: [],
  paidMinor: 0n,
  convertedTo: null,
  convertedFrom: null,
  createdBy: 'owner',
  deleted: false,
  pending: false,
};
const render = (value = doc, logoUrl?: string) =>
  renderCompanyDocHtml(value, {
    companyName: '<script>Company</script>',
    logoUrl,
    labels,
    formatMoney: (minor) => format(money(minor, 'INR'), { locale: 'en-IN' }),
    formatDate: (date) => date,
  });

describe('company document PDF', () => {
  it('shows the UPI QR only on a bill with an amount due', () => {
    const upi = { id: 'a@ybl', qrDataUrl: 'data:image/png;base64,AAAA', scanLabel: 'Scan to pay' };
    const opts = (d: typeof doc) =>
      renderCompanyDocHtml(d, {
        companyName: 'Co',
        labels,
        formatMoney: String,
        formatDate: (x) => x,
        upi,
      });
    expect(opts({ ...doc, docType: 'bill' })).toContain('data:image/png;base64,AAAA');
    expect(opts(doc)).not.toContain('a@ybl');
    expect(opts({ ...doc, docType: 'bill', paidMinor: 15000n })).not.toContain('a@ybl');
  });
  it('shows the tax line and the tax number only on a document that charges tax', () => {
    const html = (d: typeof doc) =>
      renderCompanyDocHtml(d, {
        companyName: 'Co',
        taxNumber: '33ABCDE1234F1Z5',
        labels,
        formatMoney: String,
        formatDate: (x) => x,
      });
    const taxed = html({
      ...doc,
      tax: { label: 'GST', bp: 1800 },
      taxMinor: 2700n,
      totalMinor: 17700n,
    });
    expect(taxed).toContain('GST 18%</td><td class="num">2700<');
    expect(taxed).toContain('GSTIN: 33ABCDE1234F1Z5');
    expect(taxed).toContain('This is not a tax invoice.');
    expect(html(doc)).not.toMatch(/GST/);
  });
  it('uses the exact legal footer and only the permitted wording', () => {
    const html = render();
    expect(html).toContain('This is not a tax invoice.');
    expect(html.replace('This is not a tax invoice.', '')).not.toMatch(
      /tax invoice|GSTIN|GST|Collect/i,
    );
    expect(html).toContain('EST-0001');
  });
  it('escapes all customer, company, item, phone and note text', () => {
    const html = render();
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;phone&gt;');
    expect(html).toContain('&quot;x&quot;');
  });
  it('shows payments and balance due for a part-paid bill', () => {
    const html = render({
      ...doc,
      docType: 'bill',
      status: 'part_paid',
      paidMinor: 5000n,
      payments: [{ id: 'payment', amountMinor: 5000n, paidOn: '2026-10-30' }],
    });
    expect(html).toContain('BILL-0001');
    expect(html).toContain('Balance due');
    expect(html).toContain(format(money(10000n, 'INR'), { locale: 'en-IN' }));
    expect(html).toContain('Payments received');
    expect(html).not.toMatch(/Collect/i);
  });
  it('includes only usable remote logos and escapes their attributes', () => {
    for (const url of [
      undefined,
      'file:///private/logo.png',
      'javascript:alert(1)',
      'data:image/png;base64,abc',
      'https://',
    ])
      expect(render(doc, url)).not.toContain('<img');
    expect(render(doc, 'https://example.com/logo?a=1&b=2')).toContain(
      'src="https://example.com/logo?a=1&amp;b=2"',
    );
  });
});
