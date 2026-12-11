/**
 * Which column is which, worked out before the person is asked.
 *
 * In order: Money Manager's export (./moneyManager finds its layout); a
 * preset, when the header row is exactly one a known app writes; otherwise
 * the header words in a dozen languages (./ledgerImport); and for a column
 * the headers did not name, what its cells look like (dates, amounts). The
 * column-mapping screen starts from this answer and the person corrects it.
 *
 * Presets only for formats confirmed from the app's own documentation or real
 * export files; any other app's export still reads through the header words
 * and the mapping screen.
 */

import { parseLooseAmount } from '../import/amount';
import { resolveDates } from '../import/date';
import { type CurrencyCode } from '../money/currency';
import {
  currencyInHeader,
  emptyLedgerMapping,
  foldLabel,
  ledgerCellText,
  ledgerFieldForHeader,
  ledgerHeaders,
  ledgerHeaderSignature,
  ledgerMappingGaps,
  type LedgerCell,
  type LedgerField,
  type LedgerMapping,
  type LedgerSign,
} from './ledgerImport';
import { mmLedgerMapping } from './moneyManager';

export type LedgerPresetId =
  | 'moneyManager'
  | 'waves'
  | 'wallet'
  | 'spendee'
  | 'monefy'
  | 'andromoney'
  | 'ynab'
  | 'mint'
  | 'cashew'
  | 'toshl';

/** The app names a preset is shown as. Brand names: never translated. */
export const LEDGER_PRESET_NAMES: Readonly<Record<LedgerPresetId, string>> = {
  moneyManager: 'Money Manager',
  waves: 'Waves',
  wallet: 'Wallet by BudgetBakers',
  spendee: 'Spendee',
  monefy: 'Monefy',
  andromoney: 'AndroMoney',
  ynab: 'YNAB',
  mint: 'Mint',
  cashew: 'Cashew',
  toshl: 'Toshl',
};

type Col = (header: string) => number | null;

interface Preset {
  readonly id: LedgerPresetId;
  /**
   * The mapping when this header row is the app's, else null. `col` finds a
   * header by its exact (folded) text, `cols` every column with that text.
   */
  readonly read: (
    col: Col,
    cols: (header: string) => number[],
    headers: readonly string[],
  ) => Partial<LedgerMapping> | null;
}

/**
 * Waves' own transactions export (Personal › Transactions › Export › CSV), in
 * each of the app's languages. Kept in step with the app's strings by a test
 * on the phone side.
 */
export const WAVES_EXPORT_HEADERS: readonly (readonly string[])[] = [
  ['Date', 'Type', 'Amount', 'Currency', 'Category', 'Note', 'Payment method', 'Reimbursable'],
  ['தேதி', 'வகை', 'தொகை', 'நாணயம்', 'வகைப்பாடு', 'குறிப்பு', 'செலுத்தும் முறை', 'திரும்பப் பெறத்தக்கது'],
  ['तारीख़', 'प्रकार', 'राशि', 'मुद्रा', 'श्रेणी', 'नोट', 'भुगतान का तरीका', 'वापसी योग्य'],
  ['التاريخ', 'النوع', 'المبلغ', 'العملة', 'الفئة', 'ملاحظة', 'طريقة الدفع', 'قابل للاسترداد'],
];

/** Every named header present, or null. */
function all(col: Col, ...names: string[]): (number | null)[] | null {
  const found = names.map(col);
  return found.every((index) => index !== null) ? found : null;
}

const present = (...indexes: (number | null)[]): number[] =>
  indexes.filter((index): index is number => index !== null);

/**
 * Each preset is the header row its app writes, as published or as found in
 * real exports and open-source importers of them (sources in the PR that added
 * them). Matching is on several of the app's own column names at once, so a
 * file that only shares one or two words with it still goes the generic way.
 */
const PRESETS: readonly Preset[] = [
  {
    id: 'waves',
    read: (_col, _cols, headers) => {
      const folded = headers.map(foldLabel);
      const match = WAVES_EXPORT_HEADERS.find(
        (row) =>
          folded.length >= row.length && row.every((label, i) => folded[i] === foldLabel(label)),
      );
      if (!match) return null;
      return {
        date: 0,
        type: 1,
        amount: 2,
        currency: 3,
        category: 4,
        notes: [5],
        account: 6,
        reimbursable: 7,
        decimal: 'dot',
      };
    },
  },
  {
    // account;category;currency;amount;ref_currency_amount;type;payment_type;…;note;date;…;transfer;payee;labels
    id: 'wallet',
    read: (col) => {
      const found = all(col, 'ref_currency_amount', 'payment_type', 'type', 'date', 'amount');
      if (!found) return null;
      return {
        date: col('date'),
        amount: col('amount'),
        type: col('type'),
        currency: col('currency'),
        category: col('category'),
        notes: present(col('note'), col('payee')),
        account: col('account'),
        transfer: col('transfer'),
        sign: 'negativeIsExpense',
      };
    },
  },
  {
    // Date,Wallet,Type,Category name,Amount,Currency,Note,Labels,Author
    id: 'spendee',
    read: (col) => {
      if (!all(col, 'date', 'wallet', 'type', 'category name', 'amount', 'currency')) return null;
      return {
        date: col('date'),
        amount: col('amount'),
        type: col('type'),
        currency: col('currency'),
        category: col('category name'),
        notes: present(col('note')),
        account: col('wallet'),
        sign: 'negativeIsExpense',
      };
    },
  },
  {
    // date,account,category,amount,currency,converted amount,currency,description
    id: 'monefy',
    read: (col, cols) => {
      if (!all(col, 'date', 'account', 'category', 'amount', 'converted amount', 'currency')) {
        return null;
      }
      return {
        date: col('date'),
        amount: col('amount'),
        // The first Currency is the entry's own; the second is the converted amount's.
        currency: cols('currency')[0] ?? null,
        category: col('category'),
        notes: present(col('description')),
        account: col('account'),
        sign: 'negativeIsExpense',
      };
    },
  },
  {
    // Id,Currency,Amount,Category,Sub-Category,Date,Expense(Transfer Out),Income(Transfer In),Note,…,Payee/Payer,uid,Time
    // (or the same in Traditional Chinese), under a one-line preamble.
    id: 'andromoney',
    read: (col) => {
      const out = col('Expense(Transfer Out)') ?? col('付款(轉出)');
      const into = col('Income(Transfer In)') ?? col('收款(轉入)');
      const amount = col('amount') ?? col('金額');
      const date = col('date') ?? col('日期');
      if (out === null || into === null || amount === null || date === null) return null;
      return {
        date,
        amount,
        currency: col('currency') ?? col('幣別'),
        category: col('category') ?? col('分類'),
        subcategory: col('sub-category') ?? col('子分類'),
        notes: present(col('note') ?? col('備註'), col('payee/payer') ?? col('商家(公司)')),
        accountsOutIn: { out, in: into },
        sign: 'allExpense',
      };
    },
  },
  {
    // "Account","Flag","Date","Payee","Category Group/Category","Category Group","Category","Memo","Outflow","Inflow","Cleared"
    id: 'ynab',
    read: (col) => {
      if (!all(col, 'account', 'date', 'payee', 'category group/category', 'outflow', 'inflow')) {
        return null;
      }
      return {
        date: col('date'),
        debit: col('outflow'),
        credit: col('inflow'),
        category: col('category'),
        notes: present(col('payee'), col('memo')),
        account: col('account'),
      };
    },
  },
  {
    // "Date","Description","Original Description","Amount","Transaction Type","Category","Account Name","Labels","Notes"
    id: 'mint',
    read: (col) => {
      if (!all(col, 'date', 'original description', 'amount', 'transaction type')) return null;
      return {
        date: col('date'),
        amount: col('amount'),
        type: col('transaction type'),
        category: col('category'),
        notes: present(col('description'), col('notes')),
        account: col('account name'),
        sign: 'allExpense',
      };
    },
  },
  {
    // account,amount,currency,title,note,date,income,type,category name,subcategory name,color,icon,emoji,budget,objective
    id: 'cashew',
    read: (col) => {
      if (!all(col, 'title', 'date', 'amount', 'income', 'category name', 'subcategory name')) {
        return null;
      }
      return {
        date: col('date'),
        amount: col('amount'),
        currency: col('currency'),
        category: col('category name'),
        subcategory: col('subcategory name'),
        notes: present(col('title'), col('note')),
        account: col('account'),
        sign: 'negativeIsExpense',
      };
    },
  },
  {
    // Date, Account, Category, Tags, Expense amount, Income amount, Currency, In main currency, Main currency, Description
    id: 'toshl',
    read: (col) => {
      if (!all(col, 'date', 'expense amount', 'income amount', 'in main currency')) return null;
      return {
        date: col('date'),
        debit: col('expense amount'),
        credit: col('income amount'),
        currency: col('currency'),
        category: col('category'),
        notes: present(col('description'), col('tags')),
        account: col('account'),
      };
    },
  },
];

/** What {@link detectLedgerMapping} worked out. */
export interface LedgerDetection {
  readonly mapping: LedgerMapping;
  /** One label per column ('' where the header row has none, or there is no header). */
  readonly headers: readonly string[];
  readonly preset: LedgerPresetId | null;
  /** Remembers a corrected mapping for the next file with the same header row. */
  readonly signature: string;
  /** A preset, or the headers named both the date and the amount: no need to ask first. */
  readonly confident: boolean;
}

const HEADER_SCAN_ROWS = 30;
const SAMPLE_ROWS = 200;

/** The share of a column's non-empty sample cells that read as dates. */
function dateShare(rows: readonly (readonly LedgerCell[])[], from: number, column: number): number {
  const texts: string[] = [];
  let serials = 0;
  for (let r = from; r < rows.length && r < from + SAMPLE_ROWS; r += 1) {
    const cell = rows[r]![column];
    if (cell instanceof Date) serials += 1;
    else if (typeof cell === 'number') {
      if (cell >= 20000 && cell < 80000) serials += 1;
      else texts.push(String(cell));
    } else if (typeof cell === 'string' && cell.trim() !== '') texts.push(cell);
  }
  const total = texts.length + serials;
  if (total === 0) return 0;
  // Serial numbers only count with no text: a column of plain numbers is amounts.
  if (texts.length === 0) return serials / total >= 0.9 ? 0.5 : 0;
  const read = resolveDates(texts).cells.filter((cell) => cell.iso !== null).length;
  return read / total;
}

/** The share of a column's non-empty sample cells that read as amounts. */
function amountShare(
  rows: readonly (readonly LedgerCell[])[],
  from: number,
  column: number,
): { share: number; negatives: boolean } {
  let total = 0;
  let read = 0;
  let negatives = false;
  for (let r = from; r < rows.length && r < from + SAMPLE_ROWS; r += 1) {
    const cell = rows[r]![column];
    if (typeof cell === 'number') {
      total += 1;
      read += 1;
      if (cell < 0) negatives = true;
      continue;
    }
    const text = ledgerCellText(cell);
    if (text === '') continue;
    total += 1;
    const parsed = parseLooseAmount(text, 'USD');
    if (parsed.ok) {
      read += 1;
      if (parsed.minor < 0n) negatives = true;
    }
  }
  return { share: total === 0 ? 0 : read / total, negatives };
}

/** Whichever of the first rows names the most fields. -1 when none names two. */
function findHeaderRow(rows: readonly (readonly LedgerCell[])[]): number {
  let best = -1;
  let bestScore = 1;
  const limit = Math.min(rows.length, HEADER_SCAN_ROWS);
  for (let r = 0; r < limit; r += 1) {
    const fields = new Set<LedgerField>();
    let amountish = false;
    for (const cell of rows[r]!) {
      if (typeof cell !== 'string') continue;
      const field = ledgerFieldForHeader(cell);
      if (field) fields.add(field);
      else if (currencyInHeader(cell)) amountish = true;
    }
    const score = fields.size + (amountish ? 1 : 0);
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

function finish(
  base: LedgerMapping,
  headers: readonly string[],
  preset: LedgerPresetId | null,
  confident: boolean,
): LedgerDetection {
  return {
    mapping: base,
    headers,
    preset,
    signature: base.headerRow >= 0 ? ledgerHeaderSignature(headers) : `nohdr:${headers.length}`,
    confident,
  };
}

/** The sign convention a single amount column most likely uses. */
function signFor(rows: readonly (readonly LedgerCell[])[], mapping: LedgerMapping): LedgerSign {
  if (mapping.amount === null) return 'negativeIsExpense';
  const { negatives } = amountShare(rows, mapping.headerRow + 1, mapping.amount);
  if (negatives) return 'negativeIsExpense';
  // No minus anywhere and no type column: a list of spending, most likely.
  return mapping.type === null ? 'allExpense' : 'negativeIsExpense';
}

/**
 * Work out which column holds what. Never throws; when it cannot place the
 * date or the amount, the mapping has gaps ({@link ledgerMappingGaps}) and
 * `confident` is false.
 */
export function detectLedgerMapping(rows: readonly (readonly LedgerCell[])[]): LedgerDetection {
  const mm = mmLedgerMapping(rows);
  if (mm) return finish(mm, ledgerHeaders(rows, mm.headerRow), 'moneyManager', true);

  const headerRow = findHeaderRow(rows);
  const headers = ledgerHeaders(rows, headerRow);
  const folded = headers.map(foldLabel);
  const col = (header: string): number | null => {
    const at = folded.indexOf(foldLabel(header));
    return at < 0 ? null : at;
  };
  const cols = (header: string): number[] =>
    folded.flatMap((value, index) => (value === foldLabel(header) ? [index] : []));

  if (headerRow >= 0) {
    for (const preset of PRESETS) {
      const partial = preset.read(col, cols, headers);
      if (!partial) continue;
      const mapping: LedgerMapping = { ...emptyLedgerMapping(headerRow), ...partial };
      const withSign = { ...mapping, sign: partial.sign ?? signFor(rows, mapping) };
      return finish(withSign, headers, preset.id, true);
    }
  }

  let mapping = emptyLedgerMapping(headerRow);
  const taken = new Set<number>();
  const notes: number[] = [];
  const details: number[] = [];
  let fixedCurrency: CurrencyCode | null = null;
  headers.forEach((header, index) => {
    if (headerRow < 0) return;
    const field = ledgerFieldForHeader(header);
    const code = field === null ? currencyInHeader(header) : null;
    const amountish = field === 'amount' || (field === null && code !== null);
    if (amountish && mapping.amount === null) {
      mapping = { ...mapping, amount: index };
      fixedCurrency = currencyInHeader(header);
      taken.add(index);
      return;
    }
    if (field === null || field === 'amount') return;
    if (field === 'note') notes.push(index);
    else if (field === 'description') details.push(index);
    else if ((mapping as unknown as Record<string, unknown>)[field] === null) {
      mapping = { ...mapping, [field]: index };
    } else return;
    taken.add(index);
  });
  mapping = {
    ...mapping,
    notes: [...notes, ...details],
    fixedCurrency,
  };
  // Separate paid-out and paid-in columns only when there is no single amount.
  if (mapping.amount !== null) mapping = { ...mapping, debit: null, credit: null };
  const namedByHeaders = ledgerMappingGaps(mapping).length === 0;

  // Fill what the headers did not name from what the cells look like.
  const from = headerRow + 1;
  const width = headers.length;
  if (mapping.date === null) {
    let best: { index: number; share: number } | null = null;
    for (let index = 0; index < width; index += 1) {
      if (taken.has(index)) continue;
      const share = dateShare(rows, from, index);
      if (share >= 0.6 && (!best || share > best.share)) best = { index, share };
    }
    if (best) {
      mapping = { ...mapping, date: best.index };
      taken.add(best.index);
    }
  }
  if (mapping.amount === null && mapping.debit === null && mapping.credit === null) {
    let best: { index: number; share: number } | null = null;
    for (let index = 0; index < width; index += 1) {
      if (taken.has(index)) continue;
      const { share } = amountShare(rows, from, index);
      if (share >= 0.8 && (!best || share > best.share)) best = { index, share };
    }
    if (best) {
      mapping = { ...mapping, amount: best.index };
      taken.add(best.index);
    }
  }
  if (headerRow < 0 && mapping.notes.length === 0) {
    // No header: the first column of words is the note.
    for (let index = 0; index < width; index += 1) {
      if (taken.has(index)) continue;
      const sample = rows.slice(from, from + 20).map((row) => ledgerCellText(row[index]));
      if (sample.some((text) => /\p{L}{2}/u.test(text))) {
        mapping = { ...mapping, notes: [index] };
        break;
      }
    }
  }
  mapping = { ...mapping, sign: signFor(rows, mapping) };
  return finish(mapping, headers, null, namedByHeaders);
}

/**
 * A mapping remembered for this header row, checked against the file in
 * hand: every column it names must exist. Null when it no longer fits.
 */
export function restoreLedgerMapping(
  saved: unknown,
  detection: LedgerDetection,
): LedgerMapping | null {
  if (!saved || typeof saved !== 'object') return null;
  const value = saved as Partial<LedgerMapping>;
  const width = detection.headers.length;
  const okIndex = (index: unknown): index is number | null =>
    index === null ||
    (typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < width);
  const fields = [
    'date',
    'amount',
    'debit',
    'credit',
    'type',
    'category',
    'subcategory',
    'account',
    'currency',
    'transfer',
    'reimbursable',
  ] as const;
  if (!fields.every((field) => okIndex(value[field] ?? null))) return null;
  if (
    !Array.isArray(value.notes) ||
    !value.notes.every((index) => okIndex(index) && index !== null)
  ) {
    return null;
  }
  const signs: readonly LedgerSign[] = [
    'negativeIsExpense',
    'negativeIsIncome',
    'allExpense',
    'allIncome',
  ];
  const restored: LedgerMapping = {
    ...detection.mapping,
    ...Object.fromEntries(fields.map((field) => [field, value[field] ?? null])),
    notes: value.notes as number[],
    sign: signs.includes(value.sign as LedgerSign)
      ? (value.sign as LedgerSign)
      : detection.mapping.sign,
    fixedCurrency:
      typeof value.fixedCurrency === 'string' ? (value.fixedCurrency as CurrencyCode) : null,
    dateOrder: value.dateOrder === 'dmy' || value.dateOrder === 'mdy' ? value.dateOrder : null,
    decimal:
      value.decimal === 'dot' || value.decimal === 'comma' || value.decimal === 'auto'
        ? value.decimal
        : null,
  };
  return ledgerMappingGaps(restored).length === 0 ? restored : null;
}

/** The parts of a mapping worth remembering (never Money Manager's internals). */
export function storableLedgerMapping(mapping: LedgerMapping): Record<string, unknown> {
  const { mm: _mm, idPrefix: _prefix, headerRow: _row, ...rest } = mapping;
  return rest;
}
