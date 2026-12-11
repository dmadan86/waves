/**
 * Reading any app's CSV or Excel export, or a spreadsheet somebody kept, into
 * the private ledger: column detection, the mapping the person can correct,
 * and the engine every import (Money Manager's included) goes through.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  decodeBytes,
  detectLedgerMapping,
  emptyLedgerMapping,
  LEDGER_MAX_ROWS,
  LEDGER_PARSE_STEP,
  ledgerDateOrder,
  ledgerHeaderSignature,
  ledgerMappingGaps,
  ledgerParseSteps,
  mmRecords,
  parseLedgerRows,
  previewLedgerRows,
  readTable,
  restoreLedgerMapping,
  storableLedgerMapping,
  WAVES_EXPORT_HEADERS,
  decodeTxn,
  INSTANT_TRANSFER,
  type LedgerCell,
  type LedgerMapping,
  type LedgerParse,
} from '../src';

const OPTIONS = { fallbackCurrency: 'INR' as const, idSeed: 'owner-1', today: '2026-12-11' };

function fixture(name: string): string[][] {
  const bytes = readFileSync(new URL(`./fixtures/ledger/${name}`, import.meta.url));
  const table = readTable(decodeBytes(new Uint8Array(bytes)).text);
  return table.rows.map((row) => [...row]);
}

function ok(result: LedgerParse) {
  if (!result.ok) throw new Error(`expected ok, got ${result.reason}`);
  return result;
}

function read(rows: LedgerCell[][], options: Partial<typeof OPTIONS> & { country?: string } = {}) {
  const detection = detectLedgerMapping(rows);
  return {
    detection,
    result: ok(parseLedgerRows(rows, detection.mapping, { ...OPTIONS, ...options })),
  };
}

const brief = (result: ReturnType<typeof ok>) =>
  result.rows.map((row) => [row.date, row.kind, row.amount, row.currency, row.category, row.note]);

describe('reading CSV files', () => {
  it('reads a European export: semicolons, decimal commas, a quoted delimiter, a total row', () => {
    const { detection, result } = read(fixture('european-semicolon.csv'));
    expect(detection.mapping.date).toBe(0);
    expect(detection.mapping.amount).toBe(3);
    expect(detection.mapping.currency).toBe(4);
    expect(detection.mapping.sign).toBe('negativeIsExpense');
    expect(brief(result)).toEqual([
      ['2024-01-03', 'expense', 123456n, 'EUR', 'Boodschappen', 'Albert Heijn'],
      ['2024-01-05', 'income', 325000n, 'EUR', 'Inkomen', 'Salaris januari'],
      ['2024-01-07', 'expense', 450n, 'EUR', 'Boodschappen', 'Bakker; brood'],
    ]);
    expect(result.skipped.balance).toBe(1);
    expect(result.unrecognised).toBe(0);
    expect(result.currency).toBe('EUR');
  });

  it('reads separate paid-out and paid-in columns, skipping balance rows', () => {
    const { detection, result } = read(fixture('debit-credit.csv'));
    expect(detection.confident).toBe(true);
    expect(detection.mapping.amount).toBeNull();
    expect([detection.mapping.debit, detection.mapping.credit]).toEqual([2, 3]);
    expect(result.rows.map((row) => [row.date, row.kind, row.amount, row.note])).toEqual([
      ['2024-01-02', 'expense', 450n, 'Coffee shop'],
      ['2024-01-03', 'income', 2000n, 'Refund from store'],
      ['2024-01-14', 'expense', 120000n, 'Rent'],
    ]);
    expect(result.skipped.balance).toBe(1);
    expect(result.dateOrder).toBe('dmy');
  });

  it('asks about dates that read either way round, and reads them as chosen', () => {
    const rows = fixture('ambiguous-dates.csv');
    const { detection, result } = read(rows, { country: 'IN' });
    expect(ledgerDateOrder(rows, detection.mapping, { country: 'IN' })).toEqual({
      order: 'dmy',
      ambiguous: true,
    });
    expect(result.dateOrderGuessed).toBe(true);
    expect(result.rows[0]!.date).toBe('2024-02-01');
    const us = ok(
      parseLedgerRows(rows, { ...detection.mapping, dateOrder: 'mdy' }, { ...OPTIONS }),
    );
    expect(us.rows.map((row) => row.date)).toEqual(['2024-01-02', '2024-03-04', '2024-05-06']);
    expect(us.dateOrderGuessed).toBe(false);
  });

  it('reads a UTF-16 tab-separated file with a byte-order mark', () => {
    const { detection, result } = read(fixture('utf16-bom.tsv'));
    expect(detection.mapping.type).toBe(1);
    expect(brief(result)).toEqual([
      ['2024-02-01', 'expense', 25000n, 'INR', 'Food', 'சாப்பாடு'],
      ['2024-02-02', 'income', 500000n, 'INR', 'Salary', 'شهر فبراير'],
    ]);
  });

  it('keeps a quoted note with line breaks and quotes in it as one cell', () => {
    const { result } = read(fixture('quoted-newlines.csv'));
    expect(result.rows[0]!.note).toBe('Weekly shop\nmilk, eggs and "bread"');
    expect(result.rows).toHaveLength(2);
    expect(result.rows.every((row) => row.kind === 'expense')).toBe(true);
  });
});

describe('the mapping', () => {
  const rows: LedgerCell[][] = [
    ['When', 'What', 'How much', 'Kind'],
    ['2024-05-01', 'Tea', '20', 'Expense'],
    ['2024-05-02', 'Pay', '900', 'Income'],
  ];

  it('places date and amount from the cells when the headers do not say', () => {
    const detection = detectLedgerMapping(rows);
    // "When" is a date word; "How much" is not an amount word, but its cells are amounts.
    expect(detection.mapping.date).toBe(0);
    expect(detection.mapping.amount).toBe(2);
    expect(detection.confident).toBe(false);
  });

  it('reads a file with no header row at all', () => {
    const detection = detectLedgerMapping([
      ['12/03/2024', 'Groceries', '-450.00'],
      ['14/03/2024', 'Fuel', '-1,200.00'],
      ['15/03/2024', 'Salary', '50,000.00'],
    ]);
    expect(detection.mapping.headerRow).toBe(-1);
    expect([detection.mapping.date, detection.mapping.amount]).toEqual([0, 2]);
    const result = ok(
      parseLedgerRows(
        [
          ['12/03/2024', 'Groceries', '-450.00'],
          ['14/03/2024', 'Fuel', '-1,200.00'],
          ['15/03/2024', 'Salary', '50,000.00'],
        ],
        detection.mapping,
        OPTIONS,
      ),
    );
    expect(result.rows.map((row) => [row.kind, row.amount, row.note])).toEqual([
      ['expense', 45000n, 'Groceries'],
      ['expense', 120000n, 'Fuel'],
      ['income', 5000000n, 'Salary'],
    ]);
  });

  it('treats an unsigned amount with no type as spending, and follows the choice when changed', () => {
    const plain: LedgerCell[][] = [
      ['Date', 'Amount', 'Note'],
      ['2024-05-01', '20', 'Tea'],
      ['2024-05-02', '35', 'Bus'],
    ];
    const detection = detectLedgerMapping(plain);
    expect(detection.mapping.sign).toBe('allExpense');
    const income = ok(parseLedgerRows(plain, { ...detection.mapping, sign: 'allIncome' }, OPTIONS));
    expect(income.rows.map((row) => row.kind)).toEqual(['income', 'income']);
  });

  it('never guesses past a type label it does not know', () => {
    const result = ok(
      parseLedgerRows(
        [
          ['Date', 'Type', 'Amount'],
          ['2024-05-01', 'Expense', '20'],
          ['2024-05-01', 'Adjustment', '20'],
          ['2024-05-01', 'Transfer', '20'],
        ],
        detectLedgerMapping([['Date', 'Type', 'Amount']]).mapping,
        OPTIONS,
      ),
    );
    expect(result.rows).toHaveLength(1);
    expect(result.skipped.type).toBe(1);
    expect(result.transfers).toBe(1);
  });

  it('counts each reason a row was left out, and samples the unreadable ones', () => {
    const result = ok(
      parseLedgerRows(
        [
          ['Date', 'Amount', 'Payee'],
          ['2024-05-01', '-20', 'Tea'],
          ['someday', '-20', 'Tea'],
          ['2024-05-02', 'lots', 'Tea'],
          ['2024-05-03', '0', 'Nothing'],
          ['2024-05-04', '-500', 'Transfer : Savings'],
          ['2024-05-05', '1000', 'Starting Balance'],
        ],
        detectLedgerMapping([['Date', 'Amount', 'Payee']]).mapping,
        OPTIONS,
      ),
    );
    expect(result.rows).toHaveLength(1);
    expect(result.skipped).toEqual({
      transfer: 1,
      balance: 1,
      date: 1,
      amount: 1,
      type: 0,
      zero: 1,
    });
    expect(result.unreadableLines).toEqual([3, 4, 5]);
    expect(result.unrecognised).toBe(3);
  });

  it('takes a currency from the header, a column or the cell, and otherwise the default', () => {
    const headed = read([
      ['Date', 'Amount (EUR)'],
      ['2024-01-01', '-5,50'],
    ]).result;
    expect(headed.rows[0]).toMatchObject({ currency: 'EUR', amount: 550n });
    const symbol = read([
      ['Date', 'Amount'],
      ['2024-01-01', '-£12.00'],
    ]).result;
    expect(symbol.rows[0]!.currency).toBe('GBP');
    const fixed = emptyLedgerMapping(0);
    const chosen = ok(
      parseLedgerRows(
        [
          ['Date', 'Amount'],
          ['2024-01-01', '-12'],
        ],
        { ...fixed, date: 0, amount: 1, fixedCurrency: 'USD' },
        OPTIONS,
      ),
    );
    expect(chosen.rows[0]!.currency).toBe('USD');
  });

  it('joins several note columns, the first as the note', () => {
    const rows: LedgerCell[][] = [
      ['Date', 'Amount', 'Payee', 'Memo'],
      ['2024-01-01', '-12', 'Cafe', 'with Asha'],
    ];
    const { result } = read(rows);
    expect(result.rows[0]).toMatchObject({ note: 'Cafe', description: 'with Asha' });
  });

  it('shows the first rows as they will import, with the reason for any left out', () => {
    const rows: LedgerCell[][] = [
      ['Date', 'Amount', 'Note'],
      ['2024-05-01', '-20', 'Tea'],
      ['2024-05-01', 'n/a', 'Tea'],
      ['2024-05-02', '-500', 'Transfer to savings'],
    ];
    const preview = previewLedgerRows(rows, detectLedgerMapping(rows).mapping, OPTIONS);
    expect(preview.rows.map((row) => (row.ok ? row.row.amount : row.reason))).toEqual([
      2000n,
      'amount',
      'transfer',
    ]);
  });

  it('reports what a mapping still needs', () => {
    expect(ledgerMappingGaps(emptyLedgerMapping(0))).toEqual(['date', 'amount']);
    expect(ledgerMappingGaps({ ...emptyLedgerMapping(0), date: 0, debit: 1 })).toEqual([]);
    expect(parseLedgerRows([['a']], emptyLedgerMapping(0), OPTIONS)).toEqual({
      ok: false,
      reason: 'unknown_layout',
    });
  });

  it('remembers a corrected mapping by header row, and refuses one that no longer fits', () => {
    const rows: LedgerCell[][] = [
      ['When', 'What', 'How much', 'Kind'],
      ['2024-05-01', 'Tea', '20', 'Expense'],
    ];
    const detection = detectLedgerMapping(rows);
    const corrected: LedgerMapping = { ...detection.mapping, type: 3, notes: [1] };
    const stored = JSON.parse(JSON.stringify(storableLedgerMapping(corrected)));
    expect(restoreLedgerMapping(stored, detection)).toMatchObject({ type: 3, notes: [1] });
    expect(restoreLedgerMapping({ ...stored, amount: 9 }, detection)).toBeNull();
    expect(restoreLedgerMapping('nonsense', detection)).toBeNull();
    expect(ledgerHeaderSignature(['Date', 'Amount'])).toBe(
      ledgerHeaderSignature([' date', 'AMOUNT']),
    );
    expect(ledgerHeaderSignature(['Date', 'Amount'])).not.toBe(
      ledgerHeaderSignature(['Amount', 'Date']),
    );
  });
});

describe('ids', () => {
  const rows: LedgerCell[][] = [
    ['Date', 'Amount', 'Note'],
    ['2024-05-01', '-20', 'Tea'],
    ['2024-05-01', '-20', 'Tea'],
  ];

  it('are stable across reads and tell identical rows apart', () => {
    const first = read(rows).result.rows.map((row) => row.id);
    const second = read(rows).result.rows.map((row) => row.id);
    expect(second).toEqual(first);
    expect(new Set(first).size).toBe(2);
  });

  it('never collide with a Money Manager import of the same entries', () => {
    const generic = read(rows).result.rows[0]!.id;
    const mapping = detectLedgerMapping(rows).mapping;
    const asMm = ok(parseLedgerRows(rows, { ...mapping, idPrefix: 'mm' }, OPTIONS)).rows[0]!.id;
    expect(asMm).not.toBe(generic);
  });
});

describe("Waves' own export", () => {
  it('round-trips in every language the app exports in', () => {
    const labels: Record<string, [string, string, string]> = {
      Date: ['Expense', 'Income', 'Yes'],
      தேதி: ['செலவு', 'வரவு', 'ஆம்'],
      तारीख़: ['खर्च', 'आय', 'हाँ'],
      التاريخ: ['مصروف', 'دخل', 'نعم'],
    };
    for (const header of WAVES_EXPORT_HEADERS) {
      const [expense, income, yes] = labels[header[0]!]!;
      const rows: LedgerCell[][] = [
        [...header],
        ['2024-06-01', expense, '120.50', 'INR', 'Food', 'Lunch, "office"', 'UPI', yes],
        ['2024-06-02', income, '5000', 'USD', 'Salary', '', '', ''],
      ];
      const detection = detectLedgerMapping(rows);
      expect(detection.preset, header[0]).toBe('waves');
      const result = ok(parseLedgerRows(rows, detection.mapping, OPTIONS));
      expect(
        result.rows.map((row) => [
          row.kind,
          row.amount,
          row.currency,
          row.category,
          row.note,
          row.account,
          row.reimbursable,
        ]),
        header[0],
      ).toEqual([
        ['expense', 12050n, 'INR', 'Food', 'Lunch, "office"', 'UPI', true],
        ['income', 500000n, 'USD', 'Salary', '', '', false],
      ]);
      const { records } = mmRecords(result.rows, {
        'expense:Food': { kind: 'category', id: 'food' },
        'income:Salary': { kind: 'category', id: 'salary' },
      });
      const lunch = decodeTxn(records[0]!.recordId, records[0]!.data)!;
      expect(lunch).toMatchObject({ paymentMethod: INSTANT_TRANSFER, reimbursable: true });
    }
  });
});

describe('a large history', () => {
  it(`reads ${LEDGER_MAX_ROWS.toLocaleString('en')} rows in slices, quickly`, () => {
    const rows: LedgerCell[][] = [['Date', 'Amount', 'Category', 'Note']];
    for (let i = 0; i < LEDGER_MAX_ROWS; i += 1) {
      const day = (i % 28) + 1;
      rows.push([
        `${String(day).padStart(2, '0')}/0${(i % 9) + 1}/2023`,
        i % 5 === 0 ? `${(i % 997) + 1},50` : `-${(i % 997) + 1},25`,
        ['Food', 'Travel', 'Home'][i % 3]!,
        `entry ${i}`,
      ]);
    }
    const mapping = detectLedgerMapping(rows).mapping;
    const started = performance.now();
    const steps = ledgerParseSteps(rows, mapping, OPTIONS);
    let yields = 0;
    let next = steps.next();
    while (!next.done) {
      yields += 1;
      next = steps.next();
    }
    const elapsed = performance.now() - started;
    const result = ok(next.value);
    expect(result.rows).toHaveLength(LEDGER_MAX_ROWS);
    expect(yields).toBeGreaterThanOrEqual((LEDGER_MAX_ROWS / LEDGER_PARSE_STEP) * 2 - 2);
    expect(new Set(result.rows.map((row) => row.id)).size).toBe(LEDGER_MAX_ROWS);
    // Generous for a slow CI box; locally this is well under a second.
    expect(elapsed).toBeLessThan(4000);
  });

  it(`refuses more than ${LEDGER_MAX_ROWS} entries`, () => {
    const rows: LedgerCell[][] = [['Date', 'Amount']];
    for (let i = 0; i <= LEDGER_MAX_ROWS; i += 1) rows.push(['2024-01-01', '-1']);
    expect(parseLedgerRows(rows, detectLedgerMapping(rows).mapping, OPTIONS)).toEqual({
      ok: false,
      reason: 'too_many_rows',
    });
  });
});

describe('presets', () => {
  /** The file as a CSV reader hands it over. */
  const csv = (text: string): LedgerCell[][] => readTable(text).rows.map((row) => [...row]);

  function readPreset(text: string, options: { country?: string } = {}) {
    const rows = csv(text);
    const detection = detectLedgerMapping(rows);
    const result = ok(parseLedgerRows(rows, detection.mapping, { ...OPTIONS, ...options }));
    return { detection, result };
  }

  it('reads Wallet by BudgetBakers: semicolons, signed decimal commas, a transfer column', () => {
    const { detection, result } = readPreset(
      [
        'account;category;currency;amount;ref_currency_amount;type;payment_type;payment_type_local;note;date;gps_latitude;gps_longitude;gps_accuracy_in_meters;warranty_in_month;transfer;payee;labels;envelope_id;custom_category',
        'Conto Prova;Costi, commissioni;EUR;-9,40;-9,40;Spese;CASH;Contanti;;2025-12-31 12:30:25;;;;0;false;;;8005;false',
        'Conto Prova;Stipendio;EUR;1500,00;1500,00;Income;TRANSFER;Bonifico;Dicembre;2025-12-27 09:00:00;;;;0;false;ACME;;;false',
        'Conto Prova;Transfer, withdraw;EUR;-200,00;-200,00;Expenses;CASH;Contanti;;2025-12-28 10:00:00;;;;0;true;;;;false',
      ].join('\n'),
    );
    expect(detection.preset).toBe('wallet');
    expect(
      result.rows.map((row) => [row.date, row.kind, row.amount, row.category, row.note]),
    ).toEqual([
      ['2025-12-31', 'expense', 940n, 'Costi, commissioni', ''],
      ['2025-12-27', 'income', 150000n, 'Stipendio', 'Dicembre'],
    ]);
    expect(result.rows[1]!.description).toBe('ACME');
    expect(result.transfers).toBe(1);
  });

  it('reads Spendee: typed rows, both halves of a transfer left out', () => {
    const { detection, result } = readPreset(
      [
        'Date,Wallet,Type,Category name,Amount,Currency,Note,Labels,Author',
        '2024-03-01T12:30:00+00:00,Cash,Expense,Food & Drink,-12.5,USD,Burger,,Me',
        '2024-03-02T09:00:00+00:00,Cash,Income,Salary,2000,USD,,,Me',
        '2024-03-03T10:00:00+00:00,Cash,Outgoing Transfer,Transfer,-100,USD,,,Me',
        '2024-03-03T10:00:00+00:00,Bank,Incoming Transfer,Transfer,100,USD,,,Me',
      ].join('\n'),
    );
    expect(detection.preset).toBe('spendee');
    expect(result.rows.map((row) => [row.kind, row.amount, row.category, row.account])).toEqual([
      ['expense', 1250n, 'Food & Drink', 'Cash'],
      ['income', 200000n, 'Salary', 'Cash'],
    ]);
    expect(result.transfers).toBe(2);
  });

  it("reads Monefy: two Currency columns, To/From transfers, an account's initial balance", () => {
    const { detection, result } = readPreset(
      [
        '﻿date,account,category,amount,currency,converted amount,currency,description',
        '19.07.2021,UAH,Utilities,-65,UAH,-65,UAH,Коммисия',
        '03.12.2023,EUR,Eating out,-10,EUR,-397.3,UAH,',
        '04.12.2023,EUR,Salary,2500,EUR,99000,UAH,',
        "05.12.2023,Cash,To 'Card',-50,EUR,-50,EUR,",
        "05.12.2023,Card,From 'Cash',50,EUR,50,EUR,",
        "01.12.2023,Card,Initial balance 'Card',300,EUR,300,EUR,",
      ].join('\r\n'),
    );
    expect(detection.preset).toBe('monefy');
    expect(result.rows.map((row) => [row.date, row.kind, row.amount, row.currency])).toEqual([
      ['2021-07-19', 'expense', 6500n, 'UAH'],
      ['2023-12-03', 'expense', 1000n, 'EUR'],
      ['2023-12-04', 'income', 250000n, 'EUR'],
    ]);
    expect(result.rows[0]!.note).toBe('Коммисия');
    expect(result.transfers).toBe(2);
    expect(result.skipped.balance).toBe(1);
  });

  it('reads AndroMoney: a preamble line, compact dates, accounts that decide the kind', () => {
    const { detection, result } = readPreset(
      [
        '"Windows Excel","AndroMoney",20240301',
        'Id,Currency,Amount,Category,Sub-Category,Date,Expense(Transfer Out),Income(Transfer In),Note,Periodic,Project,Payee/Payer,uid,Time',
        '1,TWD,120,Food,Lunch,20240302,Cash,,Noodles,,,Shop,abc,1230',
        '2,TWD,50000,Income,Salary,20240305,,Bank,,,,ACME,abd,900',
        '3,TWD,3000,Transfer,,20240306,Bank,Cash,,,,,abe,1000',
        '4,TWD,10000,SYSTEM,INIT_AMOUNT,20240101,,Bank,,,,,abf,0',
      ].join('\n'),
    );
    expect(detection.preset).toBe('andromoney');
    expect(detection.mapping.headerRow).toBe(1);
    expect(
      result.rows.map((row) => [row.date, row.kind, row.amount, row.subcategory, row.account]),
    ).toEqual([
      ['2024-03-02', 'expense', 12000n, 'Lunch', 'Cash'],
      ['2024-03-05', 'income', 5000000n, 'Salary', 'Bank'],
    ]);
    expect(result.transfers).toBe(1);
    expect(result.skipped.balance).toBe(1);
  });

  it('reads AndroMoney dates a spreadsheet turned into numbers', () => {
    const rows: LedgerCell[][] = [
      [
        'Id',
        'Currency',
        'Amount',
        'Category',
        'Sub-Category',
        'Date',
        'Expense(Transfer Out)',
        'Income(Transfer In)',
        'Note',
      ],
      [1, 'TWD', 120, 'Food', '', 20240302, 'Cash', '', ''],
    ];
    const { result } = read(rows);
    expect(result.rows[0]!.date).toBe('2024-03-02');
  });

  it('reads YNAB: Outflow and Inflow with symbols, transfer payees, the starting balance', () => {
    const { detection, result } = readPreset(
      [
        '﻿"Account","Flag","Date","Payee","Category Group/Category","Category Group","Category","Memo","Outflow","Inflow","Cleared"',
        '"Checking","","01/20/2026","Transfer : Brokerage","","","","Monthly investment",$1000.00,$0.00,"Cleared"',
        '"Visa","Red","01/12/2026","Pizza Place","Everyday Expenses: Dining Out","Everyday Expenses","Dining Out","",$23.50,$0.00,"Uncleared"',
        '"Checking","","01/15/2026","Employer","Inflow: Ready to Assign","Inflow","Ready to Assign","January",$0.00,"$3,200.00","Cleared"',
        '"Checking","","01/01/2026","Starting Balance","Inflow: Ready to Assign","Inflow","Ready to Assign","",$0.00,$500.00,"Cleared"',
      ].join('\r\n'),
      { country: 'US' },
    );
    expect(detection.preset).toBe('ynab');
    expect(
      result.rows.map((row) => [
        row.date,
        row.kind,
        row.amount,
        row.category,
        row.note,
        row.account,
      ]),
    ).toEqual([
      ['2026-01-12', 'expense', 2350n, 'Dining Out', 'Pizza Place', 'Visa'],
      ['2026-01-15', 'income', 320000n, 'Ready to Assign', 'Employer', 'Checking'],
    ]);
    expect(result.transfers).toBe(1);
    expect(result.skipped.balance).toBe(1);
  });

  it('reads Mint: unsigned amounts typed debit or credit, card payments as transfers', () => {
    const { detection, result } = readPreset(
      [
        '"Date","Description","Original Description","Amount","Transaction Type","Category","Account Name","Labels","Notes"',
        '"8/02/2016","Amazon","AMAZON MKTPLACE PMTS AMZN.COM/BILL WA","29.99","debit","Shopping","1234","",""',
        '"8/15/2016","Paycheck","ACME PAYROLL","2500.00","credit","Paycheck","1234","","August"',
        '"6/02/2016","Autopay Rautopay Auto","AUTOPAY 000000000000000RAUTOPAY AUTO-PMT","123.45","credit","Credit Card Payment","1234","",""',
      ].join('\n'),
    );
    expect(detection.preset).toBe('mint');
    expect(result.rows.map((row) => [row.date, row.kind, row.amount, row.note])).toEqual([
      ['2016-08-02', 'expense', 2999n, 'Amazon'],
      ['2016-08-15', 'income', 250000n, 'Paycheck'],
    ]);
    expect(result.transfers).toBe(1);
  });

  it('reads Cashew: signed amounts, title and note', () => {
    const { detection, result } = readPreset(
      [
        'account,amount,currency,title,note,date,income,type,category name,subcategory name,color,icon,emoji,budget,objective',
        'Wallet,-12.5,EUR,Coffee,oat milk,2025-01-15 12:30:45.000,false,null,Dining,Cafe,,,,,',
        'Wallet,100.0,EUR,Refund,,2025-01-16 09:00:00.000,true,null,Shopping,,,,,,',
      ].join('\n'),
    );
    expect(detection.preset).toBe('cashew');
    expect(
      result.rows.map((row) => [row.kind, row.amount, row.category, row.subcategory, row.note]),
    ).toEqual([
      ['expense', 1250n, 'Dining', 'Cafe', 'Coffee'],
      ['income', 10000n, 'Shopping', '', 'Refund'],
    ]);
  });

  it('reads Toshl: separate expense and income amounts with thousands separators', () => {
    const { detection, result } = readPreset(
      [
        'Date,Account,Category,Tags,Expense amount,Income amount,Currency,In main currency,Main currency,Description',
        '03/14/24,Cash,Food,lunch,"1,250.00",0,INR,"1,250.00",INR,Thali',
        '03/31/24,Bank,Salary,,0,"85,000.00",INR,"85,000.00",INR,March',
      ].join('\n'),
      { country: 'IN' },
    );
    expect(detection.preset).toBe('toshl');
    expect(result.rows.map((row) => [row.date, row.kind, row.amount, row.note])).toEqual([
      ['2024-03-14', 'expense', 125000n, 'Thali'],
      ['2024-03-31', 'income', 8500000n, 'March'],
    ]);
  });

  it('leaves a file that only shares a word or two with an app to the generic reading', () => {
    const detection = detectLedgerMapping(csv('Date,Payee,Amount\n2024-01-01,Cafe,-5'));
    expect(detection.preset).toBeNull();
    expect(detection.confident).toBe(true);
  });
});
