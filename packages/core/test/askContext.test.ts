import { describe, expect, it } from 'vitest';

import {
  ASK_RECORD_CAPS,
  answerAmountsAreGrounded,
  askLinkIds,
  askText,
  buildRecordsDigest,
  buildSpendingDigest,
  buildStatementDigest,
  cleanAskLinks,
  mergeGrounding,
  parseStatementDigest,
  recordsDigestIsEmpty,
  recordsGrounding,
  STATEMENT_DIGEST_MAX_BYTES,
  statementGrounding,
  type AskRecordInput,
  type PersonalTxn,
  type StatementDigestRow,
} from '../src/personal/index.js';

const TODAY = '2026-10-15';

const vehicle = (id: string, over: Record<string, unknown> = {}): AskRecordInput => ({
  id,
  kind: 'vehicle',
  data: {
    type: 'car',
    name: 'Swift',
    registration: 'KA01AB7788',
    currency: 'INR',
    status: 'active',
    notes: 'Spare key with Ravi, call +91 98450 12345',
    renewals: [
      {
        id: 'r1',
        kind: 'insurance',
        dueDate: '2026-11-20',
        provider: 'Acko',
        policyNumber: 'POL-99887766',
        amount: 1450000,
      },
      { id: 'r2', kind: 'puc', dueDate: '2026-01-02', amount: 10000 },
    ],
    ...over,
  },
});

describe('buildRecordsDigest', () => {
  it('summarises each kind, leaving notes, phones and full policy and licence numbers out', () => {
    const records: AskRecordInput[] = [
      vehicle('v1'),
      vehicle('v-sold', { status: 'sold' }),
      {
        id: 'l1',
        kind: 'licence',
        data: {
          holderName: 'Asha',
          number: 'DL-0420110012345',
          licenceClass: 'LMV',
          expiry: '2031-02-14',
        },
      },
      {
        id: 'loan1',
        kind: 'loan',
        data: {
          direction: 'lent',
          counterpart: 'Ravi Kumar Shetty',
          principal: '500000',
          currency: 'INR',
          note: 'PRIVATE LOAN NOTE',
          startDate: '2026-01-10',
          status: 'active',
        },
      },
      {
        id: 'rec1',
        kind: 'recurring',
        data: {
          txnKind: 'expense',
          amount: '64900',
          currency: 'INR',
          category: 'fun',
          note: 'Netflix',
          cadence: 'monthly',
          interval: 1,
          anchorDate: '2026-01-05',
          nextDate: '2026-11-05',
        },
      },
      {
        id: 'rec2',
        kind: 'recurring',
        data: {
          txnKind: 'expense',
          amount: '100000',
          currency: 'INR',
          note: 'Therapy with Dr Smith',
          cadence: 'monthly',
          anchorDate: '2026-01-05',
          nextDate: '2026-11-07',
        },
      },
      { id: 'b1', kind: 'budget', data: { category: 'food', limit: '1500000', currency: 'INR' } },
      { id: 'd1', kind: 'date', data: { label: 'birthday', name: 'Mom', day: 3, month: 2 } },
      {
        id: 'i1',
        kind: 'investment',
        data: {
          type: 'fd',
          name: 'SBI FD',
          currency: 'INR',
          openingInvested: '10000000',
          currentValue: '10700000',
          maturityDate: '2027-04-01',
          status: 'active',
          note: 'acct 1234567890',
        },
      },
      {
        id: 'k1',
        kind: 'child',
        data: {
          name: 'Anya',
          currency: 'INR',
          notes: 'allergic to peanuts',
          items: [
            {
              id: 'it1',
              name: 'School fee',
              terms: [
                {
                  id: 't1',
                  name: 'Term 1',
                  dueDate: '2026-06-01',
                  amount: '4000000',
                  paidOn: '2026-05-28',
                },
                { id: 't2', name: 'Term 2', dueDate: '2026-11-01', amount: '4000000' },
              ],
              plan: {
                target: '4000000',
                dueDate: '2026-11-01',
                setAside: [{ id: 's1', date: '2026-09-01', amount: '1500000' }],
              },
            },
          ],
        },
      },
      { id: 'x1', kind: 'txn', data: { amount: '1' } },
    ];
    const txns: PersonalTxn[] = [
      {
        id: 'p1',
        kind: 'expense',
        amount: 200000n,
        currency: 'INR',
        category: null,
        note: null,
        date: '2026-03-01',
        loanId: 'loan1',
        recurringId: null,
      },
    ];
    const d = buildRecordsDigest(
      records,
      [
        {
          id: 'g1',
          name: 'Flat 4B',
          currency: 'INR',
          shareMinor: '41000',
          balances: [{ currency: 'INR', balanceMinor: '-23000' }],
        },
      ],
      { today: TODAY, txns, txnsFrom: '2025-01-01' },
    );
    expect(d.vehicles).toHaveLength(1);
    expect(d.vehicles[0]).toMatchObject({ id: 'v1', name: 'Swift', registrationLast4: '7788' });
    // Upcoming renewal first, overdue after.
    expect(d.vehicles[0]!.renewals.map((r) => r.dueDate)).toEqual(['2026-11-20', '2026-01-02']);
    expect(d.vehicles[0]!.renewals[0]).toMatchObject({
      provider: 'Acko',
      amountMinor: '1450000',
      policyLast4: '7766',
    });
    expect(d.licences).toEqual([{ id: 'l1', licenceClass: 'LMV', expiry: '2031-02-14' }]);
    expect(d.loans[0]).toMatchObject({
      counterpart: 'Ravi',
      principalMinor: '500000',
      outstandingMinor: '300000',
    });
    expect(d.recurring.map((r) => r.name)).toEqual(['netflix', null]);
    expect(d.dates[0]).toMatchObject({ name: 'Mom', nextDate: '2027-02-03' });
    expect(d.investments[0]).toMatchObject({ investedMinor: '10000000', valueMinor: '10700000' });
    expect(d.kids[0]!.items[0]!.terms.map((t) => [t.name, t.paid])).toEqual([
      ['Term 2', false],
      ['Term 1', true],
    ]);
    expect(d.kids[0]!.items[0]!.saving).toEqual({
      targetMinor: '4000000',
      dueDate: '2026-11-01',
      savedMinor: '1500000',
    });
    expect(d.groups[0]).toMatchObject({ name: 'Flat 4B', yourShareMinor: '41000' });

    const text = JSON.stringify(d);
    for (const secret of [
      '98450',
      '99887766',
      'DL-0420110012345',
      'PRIVATE LOAN NOTE',
      'Therapy',
      'Dr Smith',
      'peanuts',
      '1234567890',
      'Asha',
      'Spare key',
      'Shetty',
      'KA01AB',
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(recordsDigestIsEmpty(d)).toBe(false);
  });

  it('has no outstanding when the ledger read does not reach the loan start', () => {
    const d = buildRecordsDigest(
      [
        {
          id: 'l',
          kind: 'loan',
          data: { principal: '100', currency: 'INR', startDate: '2020-01-01' },
        },
      ],
      [],
      { today: TODAY, txns: [], txnsFrom: '2025-01-01' },
    );
    expect(d.loans[0]!.outstandingMinor).toBeNull();
  });

  it('caps every list and says how many were left out', () => {
    const many = Array.from({ length: 14 }, (_, i) => vehicle(`v${i}`));
    const dates = Array.from({ length: 40 }, (_, i) => ({
      id: `d${i}`,
      kind: 'date',
      data: { name: `D${i}`, day: 1 + (i % 28), month: 1 + (i % 12) },
    }));
    const d = buildRecordsDigest([...many, ...dates], [], { today: TODAY });
    expect(d.vehicles).toHaveLength(ASK_RECORD_CAPS.vehicles);
    expect(d.dates).toHaveLength(ASK_RECORD_CAPS.dates);
    expect(d.omitted).toEqual({ vehicles: 4, dates: 15 });
  });

  it('trims long names and drops markup', () => {
    const d = buildRecordsDigest([vehicle('v', { name: `<script>${'x'.repeat(200)}` })], [], {
      today: TODAY,
    });
    expect(d.vehicles[0]!.name.length).toBeLessThanOrEqual(40);
    expect(d.vehicles[0]!.name).not.toContain('<');
    expect(askText('mail me at a@b.co or +91 98450 12345 now')).toBe('mail me at or now');
    expect(askText('see https://x.io/a or www.y.com ok')).toBe('see or ok');
  });

  it('stays fast on hostile input (no quadratic regex)', () => {
    const t0 = Date.now();
    for (const s of ['!'.repeat(200_000), 'a'.repeat(200_000), '1 '.repeat(100_000)]) askText(s);
    expect(Date.now() - t0).toBeLessThan(200);
  });

  it('is empty with nothing recorded', () => {
    expect(recordsDigestIsEmpty(buildRecordsDigest([], [], { today: TODAY }))).toBe(true);
  });
});

describe('buildStatementDigest', () => {
  const row = (
    date: string,
    amount: string,
    description: string,
    direction: 'debit' | 'credit' = 'debit',
    category?: string,
  ): StatementDigestRow => ({
    date,
    amount,
    description,
    direction,
    ...(category ? { category } : {}),
  });

  it('totals, buckets and the largest debits, with no references', () => {
    const rows = [
      row(
        '2026-03-02',
        '45000',
        'UPI-SWIGGY-SWIGGY@ICICI-ICIC0000001-627412345678-ORDER',
        'debit',
        'food',
      ),
      row(
        '2026-03-09',
        '30000',
        'UPI-SWIGGY-SWIGGY@ICICI-ICIC0000001-627499999999-ORDER',
        'debit',
        'food',
      ),
      row('2026-03-05', '1500000', 'NEFT-HDFC00012-LANDLORD RENT-REF99887766'),
      row('2026-04-01', '9000000', 'SALARY ACME', 'credit'),
      row('2026-04-02', 'abc', 'broken'),
    ];
    const d = buildStatementDigest(rows, { name: 'HDFC Mar 2026', currency: 'inr' });
    expect(d).toMatchObject({
      name: 'HDFC Mar 2026',
      from: '2026-03-02',
      to: '2026-04-01',
      currency: 'INR',
      count: 4,
      totalOut: '1575000',
      totalIn: '9000000',
    });
    expect(d.byCategory[0]).toEqual({ category: 'uncategorised', totalMinor: '1500000', count: 1 });
    expect(d.byCategory[1]).toEqual({ category: 'food', totalMinor: '75000', count: 2 });
    expect(d.topMerchants[0]).toMatchObject({ merchant: 'swiggy', totalMinor: '75000', count: 2 });
    expect(d.largest[0]).toMatchObject({ date: '2026-03-05', amount: '1500000' });
    expect(d.monthly).toEqual([
      { month: '2026-03', outMinor: '1575000', inMinor: '0' },
      { month: '2026-04', outMinor: '0', inMinor: '9000000' },
    ]);
    const text = JSON.stringify(d);
    for (const secret of ['627412345678', '99887766', 'ICIC0000001', '@ICICI'])
      expect(text).not.toContain(secret);
    // What the builder makes, the server's reader takes.
    expect(parseStatementDigest(JSON.parse(text))).toEqual(d);
  });

  it('stays under 16 KB at 10,000 rows', () => {
    const rows = Array.from({ length: 10_000 }, (_, i) =>
      row(
        `2026-${String(1 + (i % 12)).padStart(2, '0')}-1${i % 9}`,
        String(100 + i),
        `POS ${'MERCHANT'.slice(0, 1 + (i % 8))}${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + ((i * 7) % 26))} STORE`,
        i % 10 === 0 ? 'credit' : 'debit',
        `cat${i % 40}`,
      ),
    );
    const d = buildStatementDigest(rows, { name: 'Big', currency: 'INR' });
    expect(d.count).toBe(10_000);
    expect(d.byCategory).toHaveLength(12);
    expect(d.topMerchants.length).toBeLessThanOrEqual(15);
    expect(d.largest).toHaveLength(10);
    expect(JSON.stringify(d).length).toBeLessThan(STATEMENT_DIGEST_MAX_BYTES);
    expect(parseStatementDigest(d)).not.toBeNull();
  });
});

describe('parseStatementDigest', () => {
  const ok = buildStatementDigest(
    [{ date: '2026-03-02', amount: '100', description: 'Netflix', direction: 'debit' }],
    { name: 'S', currency: 'INR' },
  );
  it.each([
    ['null', null],
    ['extra key', { ...ok, iban: 'X' }],
    ['lower-case currency', { ...ok, currency: 'inr' }],
    ['a fractional count', { ...ok, count: 1.5 }],
    ['a non-digit total', { ...ok, totalOut: '1e5' }],
    [
      'an extra key in a row',
      { ...ok, largest: [{ date: null, amount: '1', merchant: null, note: 'x' }] },
    ],
  ])('refuses %s', (_n, raw) => {
    expect(parseStatementDigest(raw)).toBeNull();
  });

  it('cleans text from the phone the same way as record text', () => {
    const d = parseStatementDigest({
      ...ok,
      name: 'Mine a@b.co',
      topMerchants: [{ merchant: 'Ravi 98450 12345', totalMinor: '100', count: 1 }],
      largest: [{ date: null, amount: '100', merchant: 'www.evil.example' }],
    });
    expect(d).not.toBeNull();
    const text = JSON.stringify(d);
    for (const bad of ['@', '98450', 'www.']) expect(text).not.toContain(bad);
    expect(d!.topMerchants[0]!.merchant).toBe('Ravi');
    expect(d!.largest[0]!.merchant).toBeNull();
  });
});

describe('cleanAskLinks', () => {
  const ids = { vehicles: new Set(['v1']), groups: new Set(['g1']), kids: new Set<string>() };
  it('keeps the closed list and context ids, at most four, no duplicates', () => {
    expect(
      cleanAskLinks(
        [
          { label: 'All spending', target: 'transactions' },
          { label: 'Car', target: 'vehicle:v1' },
          { label: 'Car again', target: 'vehicle:v1' },
          { label: 'Kid', target: 'kid:k9' },
          { label: '', target: 'loans' },
          { label: 'Group', target: 'group:g1' },
          { label: 'Bills', target: 'upcoming' },
          { label: 'Budgets', target: 'budgets' },
        ],
        ids,
      ),
    ).toEqual([
      { label: 'All spending', target: 'transactions' },
      { label: 'Car', target: 'vehicle:v1' },
      { label: 'Group', target: 'group:g1' },
      { label: 'Bills', target: 'upcoming' },
    ]);
    expect(cleanAskLinks('nope', ids)).toEqual([]);
  });

  it('takes ids from a records digest', () => {
    const d = buildRecordsDigest([vehicle('v7')], [], { today: TODAY });
    expect(askLinkIds(d).vehicles.has('v7')).toBe(true);
  });
});

describe('grounding over records and a statement', () => {
  const digest = buildSpendingDigest([], { from: '2026-10-01', to: '2026-10-31', currency: 'INR' });
  const records = buildRecordsDigest([vehicle('v1')], [], { today: TODAY });
  const statement = buildStatementDigest(
    [{ date: '2026-03-05', amount: '1500000', description: 'NEFT-X-LANDLORD', direction: 'debit' }],
    { name: 'S', currency: 'USD' },
  );
  const extra = mergeGrounding(recordsGrounding(records), statementGrounding(statement));

  it('accepts record amounts and dates, and statement amounts in their own currency', () => {
    expect(
      answerAmountsAreGrounded('Insurance INR 14,500.00 is due 2026-11-20.', digest, extra),
    ).toBe(true);
    expect(answerAmountsAreGrounded('You paid USD 15,000.00 on 2026-03-05.', digest, extra)).toBe(
      true,
    );
  });

  it('refuses an invented amount or date', () => {
    expect(answerAmountsAreGrounded('Insurance INR 14,000.00 is due.', digest, extra)).toBe(false);
    expect(answerAmountsAreGrounded('It is due 2026-11-21.', digest, extra)).toBe(false);
  });

  it('without extra, dates are not checked (the old behaviour)', () => {
    expect(answerAmountsAreGrounded('Nothing on 2026-11-21.', digest)).toBe(true);
  });
});
