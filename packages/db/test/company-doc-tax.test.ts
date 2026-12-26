import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { ucEnv } from './company-uc-harness';

const { env, q, row, as, tryAs, scenario } = ucEnv();
// 1,000.00 of work.
const items = [{ description: 'Paint', qtyMilli: '1000', rateMinor: '100000' }];
const GST = { label: 'GST', bp: 1800 };

const data = (extra: Record<string, unknown> = {}) => ({
  docType: 'bill',
  customerName: 'Ravi',
  docDate: '2027-03-01',
  items,
  ...extra,
});
const save = (id: string, extra?: Record<string, unknown>) =>
  q('SELECT waves_company_doc_save($1,$2,$3)', [env.g.groupId, id, JSON.stringify(data(extra))]);
const doc = (id: string) =>
  row(
    'SELECT tax_label, tax_bp, tax_minor::int, total_minor::int, status FROM company_documents WHERE id=$1',
    [id],
  );

describe('tax on estimates and bills', () => {
  it('charges tax on the amount after the discount, rounded half up', () =>
    scenario(async () => {
      const id = randomUUID();
      await as(0, () => save(id, { tax: GST, discountMinor: '10000' }));
      expect(await doc(id)).toMatchObject({
        tax_label: 'GST',
        tax_bp: 1800,
        tax_minor: 16200,
        total_minor: 106200,
      });
      // 2.5% of 1.00 is 2.5 minor units, which rounds up to 3.
      const small = randomUUID();
      const one = [{ description: 'Nail', qtyMilli: '1000', rateMinor: '100' }];
      await as(0, () => save(small, { items: one, tax: { label: 'VAT', bp: 250 } }));
      expect((await doc(small)).tax_minor).toBe(3);
    }));

  it('has no tax unless asked', () =>
    scenario(async () => {
      const id = randomUUID();
      await as(0, () => save(id));
      expect(await doc(id)).toMatchObject({ tax_label: null, tax_minor: 0, total_minor: 100000 });
    }));

  it('an old app editing keeps the tax and works it out again; null removes it', () =>
    scenario(async () => {
      const id = randomUUID();
      await as(0, () => save(id, { tax: GST }));
      await as(0, () => save(id, { discountMinor: '50000' }));
      expect(await doc(id)).toMatchObject({ tax_bp: 1800, tax_minor: 9000, total_minor: 59000 });
      await as(0, () => save(id, { tax: null }));
      expect(await doc(id)).toMatchObject({ tax_bp: null, tax_minor: 0, total_minor: 100000 });
    }));

  it('carries the tax from an estimate to its bill, and the bill is paid only with the tax', () =>
    scenario(async () => {
      const estimate = randomUUID();
      const bill = randomUUID();
      await as(0, () => save(estimate, { docType: 'estimate', tax: GST }));
      await as(0, () => q('SELECT waves_company_doc_convert($1,$2)', [estimate, bill]));
      expect(await doc(bill)).toMatchObject({
        tax_bp: 1800,
        tax_minor: 18000,
        total_minor: 118000,
      });
      const pay = (amount: number) =>
        as(0, () =>
          q('SELECT waves_company_doc_payment($1,$2,$3,$4)', [
            bill,
            randomUUID(),
            amount,
            '2027-03-02',
          ]),
        );
      await pay(100000);
      expect((await doc(bill)).status).toBe('part_paid');
      await pay(18000);
      expect((await doc(bill)).status).toBe('paid');
      // Taking the tax off would drop the total below what was paid.
      expect(await tryAs(0, () => save(bill, { tax: null }))).toMatch(/TOTAL_BELOW_PAID/);
    }));

  it('refuses a bad label or rate', () =>
    scenario(async () => {
      for (const tax of [
        { label: '', bp: 1800 },
        { label: 'x'.repeat(25), bp: 1800 },
        { label: 'GST', bp: 0 },
        { label: 'GST', bp: 10001 },
        { label: 'GST', bp: -5 },
        { label: 'GST' },
        { label: 'GST', bp: 1800, extra: 1 },
        'GST',
      ])
        expect(await tryAs(0, () => save(randomUUID(), { tax }))).toMatch(/INVALID_DATA/);
    }));
});
