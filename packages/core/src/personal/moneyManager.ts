/**
 * Bringing somebody's history in from Realbyte's "Money Manager" app.
 *
 * Its Excel export (Settings › Backup & Restore › Export to Excel) is one sheet
 * with one row per entry: Period, Accounts, Category, Subcategory, Note, the
 * amount in the main currency (headed by its currency code, e.g. "INR"),
 * Income/Expense, Description, and on some versions the original Amount and
 * Currency after that. The layout is read from a real export only second-hand,
 * so everything here is written to survive it being slightly different:
 *
 * - **Headers are found, not assumed.** The app translates them into its own
 *   language, so a header is recognised from synonyms in a dozen languages, on
 *   whichever of the first rows has the most of them. A column nobody named
 *   falls back to its position in the English layout.
 * - **Type labels are recognised the same way** ("Exp.", "Gasto", "지출",
 *   "Transfer-Out"…). Transfers between the person's own accounts are not
 *   income or spending, so they are counted and skipped. A label nobody
 *   recognises is counted too, never guessed at.
 *
 * This file only finds Money Manager's layout and turns it into a
 * {@link LedgerMapping}; the reading itself is the shared engine in
 * ./ledgerImport, the same one every other app's export and any spreadsheet go
 * through. The category, note and record helpers below are shared the same way.
 *
 * Pure: no React, no file reading. The phone turns the workbook into rows of
 * cells and hands them here.
 */

import { CategoryId, guessCategory } from '../category/categories';
import { type ImportDateOrder } from '../import/date';
import { type CurrencyCode } from '../money/currency';
import {
  currencyInHeader,
  emptyLedgerMapping,
  foldLabel,
  LEDGER_HEADER_WORDS,
  LEDGER_MAX_ROWS,
  LEDGER_NOTE_MAX,
  ledgerCellText,
  ledgerEntryType,
  parseLedgerRows,
  type LedgerCell,
  type LedgerEntryType,
  type LedgerMapping,
  type LedgerParse,
  type LedgerParseFailure,
  type LedgerRow,
} from './ledgerImport';
import { importSourceCarried, MM_IMPORT_SOURCE } from './importSource';
import { INSTANT_TRANSFER } from './paymentMethod';
import { IncomeSourceId } from './sources';
import { encodeTxn, type TxnKind } from './types';

/** One cell as a spreadsheet reader hands it over. */
export type MmCell = LedgerCell;

/** The most entries one import takes. A decade of daily entries is ~15,000. */
export const MM_MAX_ROWS = LEDGER_MAX_ROWS;

/** Notes longer than this are cut; nothing in the ledger shows more. */
export const MM_NOTE_MAX = LEDGER_NOTE_MAX;

type Field =
  | 'date'
  | 'account'
  | 'category'
  | 'subcategory'
  | 'note'
  | 'mainAmount'
  | 'amount'
  | 'type'
  | 'description'
  | 'currency';

const fold = foldLabel;

/** The header fields Money Manager's export has. */
const MM_FIELDS = [
  'date',
  'account',
  'category',
  'subcategory',
  'note',
  'amount',
  'type',
  'description',
  'currency',
] as const;

export type MmEntryType = LedgerEntryType;

/** What an Income/Expense cell says, or null when it is not a label we know. */
export const mmEntryType = ledgerEntryType;

function headerField(text: string): Field | null {
  const raw = text.trim();
  if (raw === '') return null;
  const folded = fold(raw);
  // The main-currency amount column is headed by the currency's code: "INR", "EUR".
  if (/^[A-Za-z]{3}$/.test(raw) && currencyInHeader(raw)) {
    // …unless the code is also a word we know ("not" is Turkish for note, "chi" is not a code).
    return MM_FIELDS.find((field) => LEDGER_HEADER_WORDS[field].has(folded)) ?? 'mainAmount';
  }
  return MM_FIELDS.find((field) => LEDGER_HEADER_WORDS[field].has(folded)) ?? null;
}

/** The English layout, by position, for any column the header did not name. */
const POSITIONS: Readonly<Partial<Record<Field, number>>> = {
  date: 0,
  account: 1,
  category: 2,
  subcategory: 3,
  note: 4,
  mainAmount: 5,
  type: 6,
  description: 7,
};

const HEADER_SCAN_ROWS = 30;

/** Money Manager's word for its date column: "Period" and its translations. */
const PERIOD_WORDS = new Set(
  'period|período|periodo|zeitraum|période|periode|기간|期間|期间|период|अवधि|காலம்|الفترة'
    .split('|')
    .map(fold),
);

interface Layout {
  readonly columns: Readonly<Partial<Record<Field, number>>>;
  /** Index of the header row, or -1 when none was found. */
  readonly headerRow: number;
  /** The currency the main amount column is headed with. */
  readonly mainCurrency: CurrencyCode | null;
  /** The header row says Money Manager: a currency-coded amount or "Period". */
  readonly signature: boolean;
}

function findLayout(rows: readonly (readonly MmCell[])[]): Layout {
  let best: { row: number; columns: Partial<Record<Field, number>>; score: number } | null = null;
  const limit = Math.min(rows.length, HEADER_SCAN_ROWS);
  for (let r = 0; r < limit; r += 1) {
    const columns: Partial<Record<Field, number>> = {};
    rows[r]!.forEach((cell, index) => {
      if (typeof cell !== 'string') return;
      const field = headerField(cell);
      // The first column of a kind wins: the export repeats "Accounts" at the end.
      if (field && columns[field] === undefined) columns[field] = index;
    });
    const score = Object.keys(columns).length;
    if (score >= 3 && (!best || score > best.score)) best = { row: r, columns, score };
  }

  const columns: Partial<Record<Field, number>> = { ...(best?.columns ?? {}) };
  let mainCurrency: CurrencyCode | null = null;
  if (best && columns.mainAmount !== undefined) {
    mainCurrency = ledgerCellText(
      rows[best.row]![columns.mainAmount],
    ).toUpperCase() as CurrencyCode;
  }
  const period =
    best !== null &&
    columns.date !== undefined &&
    PERIOD_WORDS.has(fold(ledgerCellText(rows[best.row]![columns.date])));
  const signature = mainCurrency !== null || (period && columns.type !== undefined);
  // A header that named the plain "Amount" but no currency-coded column: that is the amount.
  if (columns.mainAmount === undefined && columns.amount !== undefined) {
    columns.mainAmount = columns.amount;
    delete columns.amount;
  }
  const taken = new Set(Object.values(columns));
  for (const [field, position] of Object.entries(POSITIONS) as [Field, number][]) {
    if (columns[field] === undefined && !taken.has(position)) {
      columns[field] = position;
      taken.add(position);
    }
  }
  return { columns, headerRow: best?.row ?? -1, mainCurrency, signature };
}

/** Money Manager's layout as a mapping for the shared engine. */
function mappingFor(layout: Layout, dateOrder: ImportDateOrder | null = null): LedgerMapping {
  const col = layout.columns;
  const index = (field: Field): number | null => col[field] ?? null;
  return {
    ...emptyLedgerMapping(layout.headerRow),
    date: index('date'),
    amount: index('mainAmount'),
    type: index('type'),
    category: index('category'),
    subcategory: index('subcategory'),
    // The entry's own note, then the description: kept apart for the ids.
    notes: [index('note'), index('description')].filter((at): at is number => at !== null),
    account: index('account'),
    currency: index('currency'),
    fixedCurrency: layout.mainCurrency,
    dateOrder,
    decimal: 'auto',
    mm: { altAmount: layout.mainCurrency ? index('amount') : null },
    idPrefix: 'mm',
  };
}

/**
 * The file's layout when it is recognisably Money Manager's export (a column
 * headed by a currency code, or "Period" with a type column), else null.
 */
export function mmLedgerMapping(rows: readonly (readonly MmCell[])[]): LedgerMapping | null {
  const layout = findLayout(rows);
  if (!layout.signature || layout.headerRow < 0) return null;
  return mappingFor(layout);
}

/** One entry read from the file, before any category is chosen for it. */
export type MmRow = LedgerRow;

export interface MmParseOptions {
  /** Used when neither a currency-coded column nor a Currency column says otherwise. */
  readonly fallbackCurrency: CurrencyCode;
  /** Namespaces the entry ids (the owner's id), so two accounts never share one. */
  readonly idSeed: string;
  /** For the day/month order when the dates alone cannot settle it. */
  readonly country?: string | null;
  readonly dateOrder?: ImportDateOrder;
  /** YYYY-MM-DD; only its year is used, for two-digit years. */
  readonly today?: string;
}

export type MmParseFailure = LedgerParseFailure;

export type MmParse = LedgerParse;

/**
 * Read a Money Manager export. Never throws.
 *
 * `rows` is the first non-empty sheet, top to bottom, cells as the reader found
 * them (numbers for date and number cells, strings otherwise).
 */
export function parseMoneyManagerRows(
  rows: readonly (readonly MmCell[])[],
  options: MmParseOptions,
): MmParse {
  const nonEmpty = rows.some((row) => row.some((cell) => ledgerCellText(cell) !== ''));
  if (!nonEmpty) return { ok: false, reason: 'empty' };
  const layout = findLayout(rows);
  const col = layout.columns;
  if (col.type === undefined || col.mainAmount === undefined || col.date === undefined) {
    return { ok: false, reason: 'unknown_layout' };
  }
  return parseLedgerRows(rows, mappingFor(layout), options);
}

// ───────────────────────────────────────────────────────────── categories ──

/** One of the file's categories, as the mapping step lists it. */
export interface MmCategoryGroup {
  /** `${kind}:${name}`: income and expense categories map separately. */
  readonly key: string;
  readonly kind: TxnKind;
  /** Money Manager's name; '' for entries with no category. */
  readonly name: string;
  readonly count: number;
  /** Sum per currency, minor units. */
  readonly totals: Readonly<Record<string, bigint>>;
}

export function mmCategoryKey(kind: TxnKind, name: string): string {
  return `${kind}:${name}`;
}

/** The file's categories: spending first, then income, each most-used first. */
export function mmCategoryGroups(rows: readonly MmRow[]): MmCategoryGroup[] {
  const groups = new Map<
    string,
    { kind: TxnKind; name: string; count: number; totals: Record<string, bigint> }
  >();
  for (const row of rows) {
    const key = mmCategoryKey(row.kind, row.category);
    let group = groups.get(key);
    if (!group) {
      group = { kind: row.kind, name: row.category, count: 0, totals: {} };
      groups.set(key, group);
    }
    group.count += 1;
    group.totals[row.currency] = (group.totals[row.currency] ?? 0n) + row.amount;
  }
  return [...groups.entries()]
    .map(([key, group]) => ({ key, ...group }))
    .sort(
      (a, b) =>
        (a.kind === b.kind ? 0 : a.kind === 'expense' ? -1 : 1) ||
        b.count - a.count ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
}

/** Money Manager's default category names (and common ones) to ours. */
const EXPENSE_NAMES: Readonly<Record<string, string>> = {
  food: CategoryId.Food,
  foodanddrink: CategoryId.Food,
  eatingout: CategoryId.Food,
  restaurant: CategoryId.Food,
  sociallife: CategoryId.Entertainment,
  culture: CategoryId.Entertainment,
  entertainment: CategoryId.Entertainment,
  hobbies: CategoryId.Entertainment,
  transport: CategoryId.Travel,
  transportation: CategoryId.Travel,
  travel: CategoryId.Travel,
  car: CategoryId.Travel,
  fuel: CategoryId.Travel,
  household: CategoryId.Home,
  home: CategoryId.Home,
  rent: CategoryId.Home,
  bills: CategoryId.Home,
  utilities: CategoryId.Home,
  apparel: CategoryId.Shopping,
  clothing: CategoryId.Shopping,
  clothes: CategoryId.Shopping,
  shopping: CategoryId.Shopping,
  beauty: CategoryId.Shopping,
  health: CategoryId.Health,
  medical: CategoryId.Health,
  healthcare: CategoryId.Health,
  gift: CategoryId.Gifts,
  gifts: CategoryId.Gifts,
  groceries: CategoryId.Groceries,
  grocery: CategoryId.Groceries,
  accommodation: CategoryId.Stay,
  lodging: CategoryId.Stay,
};

const INCOME_NAMES: Readonly<Record<string, string>> = {
  salary: IncomeSourceId.Salary,
  wages: IncomeSourceId.Salary,
  wage: IncomeSourceId.Salary,
  paycheck: IncomeSourceId.Salary,
  bonus: IncomeSourceId.Bonus,
  business: IncomeSourceId.Business,
  freelance: IncomeSourceId.Freelance,
  rent: IncomeSourceId.Rent,
  rental: IncomeSourceId.Rent,
  interest: IncomeSourceId.Interest,
  dividend: IncomeSourceId.Dividends,
  dividends: IncomeSourceId.Dividends,
  investment: IncomeSourceId.Investment,
  investments: IncomeSourceId.Investment,
  pension: IncomeSourceId.Pension,
  commission: IncomeSourceId.Commission,
  royalties: IncomeSourceId.Royalties,
  refund: IncomeSourceId.Refund,
  refunds: IncomeSourceId.Refund,
  cashback: IncomeSourceId.Refund,
  gift: IncomeSourceId.Gift,
  gifts: IncomeSourceId.Gift,
  allowance: IncomeSourceId.Benefit,
  benefit: IncomeSourceId.Benefit,
  benefits: IncomeSourceId.Benefit,
};

/** The catch-all a kind falls back to. */
export function mmFallbackCategory(kind: TxnKind): string {
  return kind === 'income' ? IncomeSourceId.Other : CategoryId.Other;
}

/**
 * Our best guess for where a Money Manager category belongs.
 *
 * In order: a category of the person's own (or a built-in, by its label in their
 * language) with exactly this name; Money Manager's default names; the expense
 * keyword table; then "Other". `choices` are what the person could pick for this
 * kind, so a guess is always one of them.
 */
export function suggestMmCategory(
  name: string,
  kind: TxnKind,
  choices: readonly { readonly id: string; readonly label: string }[] = [],
  country?: string | null,
): string {
  const folded = fold(name.replace(/&/g, 'and'));
  if (folded === '') return mmFallbackCategory(kind);
  const exact = choices.find((choice) => fold(choice.label.replace(/&/g, 'and')) === folded);
  if (exact) return exact.id;
  const table = kind === 'income' ? INCOME_NAMES : EXPENSE_NAMES;
  const named = table[folded];
  if (named) return named;
  if (kind === 'expense') {
    const guessed = guessCategory(name, country);
    if (guessed) return guessed;
  } else {
    for (const word of name.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
      const hit = INCOME_NAMES[fold(word)];
      if (hit) return hit;
    }
  }
  return mmFallbackCategory(kind);
}

// ───────────────────────────────────────────────────────── payment method ──

const METHOD_WORDS: ReadonlyArray<readonly [string, string]> = [
  [
    'cash',
    'cash|efectivo|dinheiro|espèces|especes|bargeld|contanti|현금|現金|现金|наличные|нал|नकद|कैश|ரொக்கம்|பணம்|نقد|نقدي|nakit|tunai|tiềnmặt',
  ],
  [
    'card',
    'card|cards|creditcard|debitcard|visa|mastercard|amex|rupay|tarjeta|cartão|cartao|carte|karte|carta|카드|カード|信用卡|卡|карта|кредитка|कार्ड|அட்டை|கார்டு|بطاقة|kart|kartu|thẻ',
  ],
  [INSTANT_TRANSFER, 'upi|gpay|googlepay|phonepe|paytm|bhim|zelle|payid|pix|bizum|venmo'],
  [
    'wallet',
    'wallet|ewallet|paypal|applepay|alipay|wechatpay|monedero|carteira|portefeuille|geldbörse|지갑|財布|钱包|кошелёк|кошелек|वॉलेट|பணப்பை|محفظة|cüzdan|dompet|víđiệntử',
  ],
  [
    'bank',
    'bank|bankaccount|bankaccounts|accounts|account|savings|checking|current|banco|banque|konto|girokonto|conto|은행|銀行|银行|банк|бэнк|बैंक|வங்கி|بنك|مصرف|banka|ngânhàng',
  ],
];

const METHOD_LOOKUP = new Map<string, string>(
  METHOD_WORDS.flatMap(([method, words]) =>
    words.split('|').map((word) => [fold(word), method] as const),
  ),
);

/**
 * How an entry was paid, read from Money Manager's account name — or null when
 * the name does not clearly say. `bare` is true when the name is nothing but
 * the method itself ("Cash", "Bank Accounts"), so it adds nothing to a note.
 */
export function mmPaymentMethod(account: string): { method: string; bare: boolean } | null {
  const folded = fold(account);
  if (folded === '') return null;
  const whole = METHOD_LOOKUP.get(folded);
  if (whole) return { method: whole, bare: true };
  for (const word of account.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    const hit = METHOD_LOOKUP.get(fold(word));
    if (hit) return { method: hit, bare: false };
  }
  return null;
}

// ───────────────────────────────────────────────────────────────── writing ──

/** Where one of the file's categories goes: a category of ours, or nowhere. */
export type MmCategoryTarget =
  { readonly kind: 'category'; readonly id: string } | { readonly kind: 'skip' };

/**
 * The entry's note: its own note, then the subcategory, then the description,
 * joined with " · ". The Money Manager category leads when it was filed under
 * a catch-all, so "Pets" is not lost inside "Other"; the account trails when it
 * says more than the payment method can.
 */
export function mmNote(
  row: MmRow,
  options: { readonly keepCategory: boolean; readonly keepAccount: boolean },
): string | null {
  const parts = [
    options.keepCategory ? row.category : '',
    row.note,
    row.subcategory,
    row.description,
    options.keepAccount ? row.account : '',
  ]
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter((part) => part !== '');
  const unique = parts.filter(
    (part, index) =>
      parts.findIndex((other) => other.toLowerCase() === part.toLowerCase()) === index,
  );
  if (unique.length === 0) return null;
  const joined = unique.join(' · ');
  return joined.length > MM_NOTE_MAX ? `${joined.slice(0, MM_NOTE_MAX - 1).trimEnd()}…` : joined;
}

/** One ledger record to write, ready for the personal upsert. */
export interface MmRecord {
  readonly recordId: string;
  readonly data: Record<string, unknown>;
}

/**
 * The ledger records for the rows, under the chosen categories. Rows whose
 * category maps to `skip` (or to nothing) are left out and counted.
 */
export function mmRecords(
  rows: readonly MmRow[],
  targets: Readonly<Record<string, MmCategoryTarget>>,
  /** The `importSource` tag each entry carries (see `importSourceFor`); null for none. */
  source: string | null = MM_IMPORT_SOURCE,
): { readonly records: MmRecord[]; readonly skipped: number } {
  const records: MmRecord[] = [];
  let skipped = 0;
  for (const row of rows) {
    const target = targets[mmCategoryKey(row.kind, row.category)];
    if (!target || target.kind === 'skip') {
      skipped += 1;
      continue;
    }
    const method = mmPaymentMethod(row.account);
    const catchAll = target.id === mmFallbackCategory(row.kind);
    records.push({
      recordId: row.id,
      data: encodeTxn({
        kind: row.kind,
        amount: row.amount,
        currency: row.currency,
        category: target.id,
        note: mmNote(row, { keepCategory: catchAll, keepAccount: !method || !method.bare }),
        date: row.date,
        loanId: null,
        recurringId: null,
        paymentMethod: method?.method ?? null,
        reimbursable: row.reimbursable ?? false,
        // Marks the entry as imported (the server counts these for the switcher
        // bonus). None for a file that is not another app's history.
        ...(source ? { carried: importSourceCarried(source) } : {}),
      }),
    });
  }
  return { records, skipped };
}
