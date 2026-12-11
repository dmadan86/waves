/**
 * Bringing somebody's history in from another money app's export, or from any
 * spreadsheet they kept themselves, into the private ledger.
 *
 * One engine for every such file. A file is rows of cells (a CSV read by
 * `readTable`, a sheet read by SheetJS); a {@link LedgerMapping} says which
 * column holds what; {@link parseLedgerRows} turns the rows into ledger
 * entries plus an honest count of what it left out and why. Money Manager's
 * export (./moneyManager) is one way of arriving at a mapping, the presets
 * (./ledgerPresets) are others, and the column-mapping screen is the last.
 *
 * - **Amounts** are read digit by digit into minor units (ADR-003), decimal
 *   comma or point settled once per column, never through float arithmetic.
 *   An amount is one signed column, a column plus a type column, or separate
 *   paid-out and paid-in columns.
 * - **Dates** may be real date cells (serial numbers) or text in either
 *   day/month order; the order is settled once for the whole column, and a
 *   file that cannot settle it says so (`dateOrderAmbiguous`) so a screen can ask.
 * - **Transfers** between the person's own accounts, and opening-balance or
 *   total rows, are not spending or income: they are counted and left out.
 *   A row nobody could read is counted too, never guessed at.
 *
 * Every entry gets an id derived from what it says and how many identical
 * entries came before it in the file, so importing the same file twice finds
 * the first import's entries already there instead of writing them again.
 *
 * Pure: no React, no file reading. The work is a generator that yields every
 * {@link LEDGER_PARSE_STEP} rows, so a phone can paint between slices of a
 * 20,000-row history; {@link parseLedgerRows} simply runs it to the end.
 */

import { deterministicId } from '../ids';
import { detectDecimalStyle, parseLooseAmount, type DecimalStyle } from '../import/amount';
import { excelSerialToIso, resolveDates, type ImportDateOrder } from '../import/date';
import { isCurrencyCode, minorUnitExponent, type CurrencyCode } from '../money/currency';
import type { TxnKind } from './types';

/** One cell as a spreadsheet or CSV reader hands it over. */
export type LedgerCell = string | number | boolean | Date | null | undefined;

/** The most entries one import takes. A decade of daily entries is ~15,000. */
export const LEDGER_MAX_ROWS = 20_000;

/** Notes longer than this are cut; nothing in the ledger shows more. */
export const LEDGER_NOTE_MAX = 500;

/** Rows handled between two yields of {@link ledgerParseSteps}. */
export const LEDGER_PARSE_STEP = 1_000;

// ────────────────────────────────────────────────────────────── vocabulary ──

/** Lowercase, no spaces, dots, dashes or underscores, compatibility-folded. */
export function foldLabel(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s._\-:()]/g, '');
}

/** A `|`-separated word list, folded. */
const set = (words: string): ReadonlySet<string> => new Set(words.split('|').map(foldLabel));

/** What a header can name. `amount` is the signed (or typed) single amount column. */
export type LedgerField =
  | 'date'
  | 'amount'
  | 'debit'
  | 'credit'
  | 'type'
  | 'category'
  | 'subcategory'
  | 'note'
  | 'description'
  | 'account'
  | 'currency'
  | 'transfer';

/**
 * Header words per field, in the languages people keep money apps in. Money
 * Manager translates its export's headers into the app's language; other apps
 * do the same or not at all, so one list serves every file.
 */
export const LEDGER_HEADER_WORDS: Readonly<Record<LedgerField, ReadonlySet<string>>> = {
  date: set(
    'period|date|time|datetime|date/time|day|when|transaction date|transactiondate|posted date|posting date|booking date|value date|created|created at|fecha|período|periodo|data|datum|zeitraum|buchungsdatum|période|periode|기간|날짜|期間|日付|日期|期间|период|дата|तारीख|तारीख़|दिनांक|अवधि|தேதி|காலம்|التاريخ|الفترة|tarih|tanggal|ngày|thờigian',
  ),
  account: set(
    'accounts|account|account name|rekening|wallet|wallet name|payment method|payment type|paid with|method|cuentas|cuenta|contas|conta|comptes|compte|konten|konto|conti|자산|계좌|口座|資産|账户|帳戶|资产|счета|счёт|счет|खाता|खाते|भुगतान का तरीका|கணக்கு|கணக்குகள்|செலுத்தும் முறை|الحسابات|حساب|طريقة الدفع|hesap|akun|tàikhoản',
  ),
  category: set(
    'category|category name|main category|categoría|categoria|catégorie|kategorie|categorie|분류|카테고리|カテゴリー|カテゴリ|分類|分类|类别|類別|категория|श्रेणी|வகை|வகைப்பாடு|الفئة|التصنيف|kategori|danhmục',
  ),
  subcategory: set(
    'subcategory|sub category|sub-category|子分類|subcategoría|subcategoria|sous-catégorie|souscatégorie|unterkategorie|sottocategoria|소분류|하위분류|サブカテゴリー|サブカテゴリ|子分类|子分類|小分類|подкатегория|उपश्रेणी|துணை வகை|துணைவகை|الفئة الفرعية|altkategori|subkategori|danhmụccon',
  ),
  note: set(
    'note|notes|memo|payee|merchant|title|name|comment|comments|remark|remarks|nota|notas|remarque|notiz|notizen|메모|メモ|备注|備註|笔记|заметка|примечание|नोट|टिप्पणी|குறிப்பு|ملاحظة|not|catatan|ghichú',
  ),
  description: set(
    'description|details|narration|omschrijving|particulars|original description|descripción|descrição|descricao|beschreibung|verwendungszweck|descrizione|설명|内容|説明|描述|说明|описание|विवरण|விவரம்|விளக்கம்|الوصف|açıklama|deskripsi|môtả',
  ),
  amount: set(
    'amount|value|sum|transaction amount|bedrag|importe|monto|cantidad|valor|montant|betrag|importo|금액|金額|金额|сумма|राशि|रकम|தொகை|المبلغ|tutar|jumlah|sốtiền',
  ),
  debit: set(
    'debit|debits|debit amount|withdrawal|withdrawals|withdrawal amount|outflow|outflows|money out|paid out|spent|spending|expense amount|expenses amount|dr|out|cargo|débito|débit|soll|uscita|출금|支出金額|расход|नामे|डेबिट|பற்று|مدين',
  ),
  credit: set(
    'credit|credits|credit amount|deposit|deposits|deposit amount|inflow|inflows|money in|paid in|received|income amount|cr|in|abono|crédito|crédit|haben|entrata|입금|収入金額|приход|जमा|क्रेडिट|வரவு|دائن',
  ),
  type: set(
    'income/expense|income/expenses|expense/income|type|transaction type|entry type|record type|kind|flow|direction|tipo|typ|тип|유형|구분|種類|类型|類型|प्रकार|வகைமை|النوع|tür|jenis|loại|ingreso/gasto|ingresos/gastos|receita/despesa|receitas/despesas|revenu/dépense|revenus/dépenses|einnahmen/ausgaben|einnahme/ausgabe|entrate/uscite|수입/지출|収入/支出|收入/支出|доход/расход|доходы/расходы|आय/व्यय|வருமானம்/செலவு|دخل/مصروف|الدخل/المصروفات|gelir/gider|pemasukan/pengeluaran|thu/chi',
  ),
  currency: set(
    'currency|currency code|ccy|幣別|moneda|moeda|devise|währung|valuta|통화|화폐|通貨|货币|貨幣|币种|валюта|मुद्रा|நாணயம்|العملة|parabirimi|matauang|tiềntệ',
  ),
  transfer: set('transfer|is transfer|istransfer'),
};

const EXPENSE_WORDS = set(
  'exp|expense|expenses|expenditure|spending|spend|outflow|out|debit|dr|withdrawal|payment|purchase|gasto|gastos|despesa|despesas|dépense|dépenses|depense|depenses|ausgabe|ausgaben|spesa|spese|uscita|uscite|지출|支出|расход|расходы|व्यय|खर्च|செலவு|مصروف|مصروفات|نفقات|gider|pengeluaran|chi|chitiêu',
);

const INCOME_WORDS = set(
  'inc|income|incomes|revenue|earning|earnings|inflow|in|credit|cr|deposit|ingreso|ingresos|receita|receitas|revenu|revenus|einnahme|einnahmen|entrata|entrate|수입|収入|收入|доход|доходы|आय|வருமானம்|வரவு|دخل|إيراد|ايراد|gelir|pemasukan|pendapatan|thu|thunhập',
);

/** Matched as a prefix of the folded label: "Transfer-Out" folds to "transferout". */
const TRANSFER_STEMS =
  'transfer|trf|transf|traspaso|traslado|virement|überweisung|umbuchung|trasferimento|giroconto|이체|振替|转账|轉帳|转帐|перевод|स्थानांतरण|ट्रांसफर|பரிமாற்றம்|تحويل|transfert|chuyển'
    .split('|')
    .map(foldLabel);

/** Whole labels that are transfers: Spendee's "Outgoing Transfer" and "Incoming Transfer". */
const TRANSFER_WORDS = set('outgoing transfer|incoming transfer|transfers');

export type LedgerEntryType = 'expense' | 'income' | 'transfer';

/** What a type cell says, or null when it is not a label we know. */
export function ledgerEntryType(label: string): LedgerEntryType | null {
  const folded = foldLabel(label);
  if (folded === '') return null;
  if (TRANSFER_WORDS.has(folded) || TRANSFER_STEMS.some((stem) => folded.startsWith(stem))) {
    return 'transfer';
  }
  if (EXPENSE_WORDS.has(folded)) return 'expense';
  if (INCOME_WORDS.has(folded)) return 'income';
  return null;
}

/** The field a header names, or null. A bare currency code is not decided here. */
export function ledgerFieldForHeader(text: string): LedgerField | null {
  // Numbered headers ("(1)Type", "(10) Label") are matched without the number.
  const folded = foldLabel(text.replace(/^\s*\(\d+\)\s*/, ''));
  if (folded === '') return null;
  for (const field of Object.keys(LEDGER_HEADER_WORDS) as LedgerField[]) {
    if (LEDGER_HEADER_WORDS[field].has(folded)) return field;
  }
  return null;
}

/**
 * The currency a header carries: `INR` on its own, `Amount (EUR)`, `Betrag EUR`.
 * Null when the header names none.
 */
export function currencyInHeader(text: string): CurrencyCode | null {
  const raw = text.trim();
  const whole = /^[A-Za-z]{3}$/.test(raw) ? raw.toUpperCase() : null;
  if (whole && ISO_CURRENCIES.has(whole)) return whole as CurrencyCode;
  const tagged = /(?:\(|\[|\s)([A-Z]{3})(?:\)|\]|$)/.exec(raw);
  if (tagged && ISO_CURRENCIES.has(tagged[1]!)) return tagged[1] as CurrencyCode;
  return null;
}

/**
 * The ISO 4217 codes in use. A header is only taken for a currency when it is
 * one of these: "Tag", "uid" and "Fee" are three letters too.
 */
const ISO_CURRENCIES: ReadonlySet<string> = new Set(
  (
    'AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP ' +
    'BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP ' +
    'GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR ' +
    'KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK ' +
    'MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR ' +
    'SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH ' +
    'UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWL'
  ).split(' '),
);

// ─────────────────────────────────────────────────────────────────── cells ──

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

function localIso(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A cell as trimmed text; a Date cell as the calendar day it shows. */
export function ledgerCellText(cell: LedgerCell): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? '' : localIso(cell);
  return String(cell).trim();
}

/**
 * A name (category, subcategory, account) without the icon an app puts in
 * front of it. Money Manager writes "🍜 Food"-style names, and on its Android
 * build the emoji arrives mangled into a private-use character (U+F35C) plus a
 * space; either way the icon is not part of the name.
 */
export function ledgerLabelText(cell: LedgerCell): string {
  return ledgerCellText(cell)
    .replace(/\p{So}|\p{Co}|\p{Cs}|\u200d|\ufe0e|\ufe0f|\u20e3/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A signed amount from one cell, or null when the cell holds no readable amount. */
function readAmount(
  cell: LedgerCell,
  currency: CurrencyCode,
  decimal: DecimalStyle | 'auto',
): { minor: bigint; currency: CurrencyCode | null } | null {
  if (typeof cell === 'number') {
    if (!Number.isFinite(cell)) return null;
    // A number cell is a float already; fix it to the currency's places as text
    // and read that, so the bigint never comes from float arithmetic.
    const text = Math.abs(cell).toFixed(minorUnitExponent(currency));
    if (/e/i.test(text)) return null;
    const read = parseLooseAmount(text, currency, 'dot');
    if (!read.ok) return null;
    return { minor: cell < 0 ? -read.minor : read.minor, currency: null };
  }
  const text = ledgerCellText(cell);
  if (text === '') return null;
  const read = parseLooseAmount(text, currency, decimal);
  return read.ok ? { minor: read.minor, currency: read.currency } : null;
}

const abs = (value: bigint): bigint => (value < 0n ? -value : value);

const TRUTHY = set('true|yes|y|1|x|✓|sí|si|oui|ja|はい|是|да|हाँ|ஆம்|نعم');

/** Opening/closing balances, totals and subtotals: rows that are not entries. */
const BALANCE_WORDS = new RegExp(
  [
    String.raw`^(?:grand |sub-?|sub )?(?:totals?|totaal|gesamt|gesamtsumme|summe|totale|итого|всего|合計|合计|总计|小計|小计|कुल|योग|மொத்தம்|المجموع|الإجمالي)(?:[\s:]|$)`,
    String.raw`^(?:opening|closing|starting|initial|start|beginning|carried|brought) (?:balance|forward)(?:[\s:]|$)`,
    '^balance(?: (?:b/?f|c/?f|brought forward|carried forward))?$',
    String.raw`^(?:saldo (?:inicial|final|anterior|iniziale|finale)|solde (?:initial|final)|anfangssaldo|endsaldo|beginsaldo|eindsaldo)(?:[\s:]|$)`,
    // AndroMoney files each account's opening balance under the category SYSTEM.
    '^system$',
  ].join('|'),
  'iu',
);

const isBalanceText = (text: string): boolean =>
  text !== '' && BALANCE_WORDS.test(text.normalize('NFKC').replace(/\s+/g, ' ').trim());

/** "Transfer : Savings" (YNAB's payee), "Transfer to Savings", Cashew's "Transferred Balance". */
const TRANSFER_NOTE = /^(?:transfer\s*(?::|to\b|from\b|$)|transferred balance$)/i;

/**
 * A category that is a transfer: Monefy's "To 'Card'" and "From 'Cash'", Mint's
 * "Transfer" and "Credit Card Payment", Wallet's "Transfer, withdraw".
 */
const TRANSFER_CATEGORY =
  /^(?:transfers?(?:\s*(?::|,|to\b|from\b).*)?|(?:to|from) '[^']+'|credit card payment)$/i;

// ──────────────────────────────────────────────────────────────── mapping ──

/**
 * How the amount column's sign reads when no type column says otherwise.
 * `allExpense`/`allIncome`: every row is that kind, whatever its sign.
 */
export type LedgerSign = 'negativeIsExpense' | 'negativeIsIncome' | 'allExpense' | 'allIncome';

/** Which column holds what. Column indexes are 0-based; null is "none". */
export interface LedgerMapping {
  /** Index of the header row, or -1 when the file has none. */
  readonly headerRow: number;
  readonly date: number | null;
  /** A single amount column (signed, or typed by `type`). */
  readonly amount: number | null;
  /** Separate paid-out (expense) and paid-in (income) columns, used when `amount` is null. */
  readonly debit: number | null;
  readonly credit: number | null;
  /** Expense / Income / Transfer labels. */
  readonly type: number | null;
  readonly sign: LedgerSign;
  readonly category: number | null;
  readonly subcategory: number | null;
  /** Note columns, joined in this order. The first is the entry's own note. */
  readonly notes: readonly number[];
  readonly account: number | null;
  /** A column naming each row's currency. */
  readonly currency: number | null;
  /** Every amount is in this currency; wins over `currency`. Null: the column, else the default. */
  readonly fixedCurrency: CurrencyCode | null;
  /** A yes/no "is this a transfer" column. */
  readonly transfer: number | null;
  /** A "reimbursable" yes/no column (Waves' own export). */
  readonly reimbursable: number | null;
  /**
   * AndroMoney's two account columns: an entry names the account money left
   * (an expense), the account it arrived in (income), or both (a transfer).
   * When set, these decide the kind and the account.
   */
  readonly accountsOutIn?: { readonly out: number; readonly in: number } | null;
  /** The person's day/month choice; null detects it from the column. */
  readonly dateOrder: ImportDateOrder | null;
  /** The decimal point; null detects it from the amount columns. */
  readonly decimal: DecimalStyle | 'auto' | null;
  /**
   * Money Manager's quirks: every entry must carry a type label (a row
   * without one is a heading or a total, not an entry); a second amount column
   * stands in, in its own Currency, when the main one is empty; and the
   * generic balance/transfer wording checks are off, since its type labels
   * already say.
   */
  readonly mm?: { readonly altAmount: number | null } | null;
  /** Namespaces the entry ids, so two ways of reading one file never collide. */
  readonly idPrefix: string;
}

/** A mapping with nothing chosen yet. */
export function emptyLedgerMapping(headerRow: number): LedgerMapping {
  return {
    headerRow,
    date: null,
    amount: null,
    debit: null,
    credit: null,
    type: null,
    sign: 'negativeIsExpense',
    category: null,
    subcategory: null,
    notes: [],
    account: null,
    currency: null,
    fixedCurrency: null,
    transfer: null,
    reimbursable: null,
    accountsOutIn: null,
    dateOrder: null,
    decimal: null,
    mm: null,
    idPrefix: 'imp',
  };
}

/** What the mapping still lacks before anything can be read. */
export function ledgerMappingGaps(mapping: LedgerMapping): ('date' | 'amount')[] {
  const gaps: ('date' | 'amount')[] = [];
  if (mapping.date === null) gaps.push('date');
  if (mapping.amount === null && mapping.debit === null && mapping.credit === null) {
    gaps.push('amount');
  }
  return gaps;
}

// ───────────────────────────────────────────────────────────────── parsing ──

/** One entry read from the file, before any category is chosen for it. */
export interface LedgerRow {
  /** 1-based row number in the sheet, so a message can point at it. */
  readonly line: number;
  /** YYYY-MM-DD. */
  readonly date: string;
  readonly kind: TxnKind;
  /** Positive minor units. */
  readonly amount: bigint;
  readonly currency: CurrencyCode;
  /** The file's own category name; '' when the cell was blank. */
  readonly category: string;
  readonly subcategory: string;
  readonly account: string;
  /** The first note column. */
  readonly note: string;
  /** Every other note column, joined. */
  readonly description: string;
  readonly reimbursable?: boolean;
  /** The ledger id this entry is written under; the same on every import of the file. */
  readonly id: string;
}

export interface LedgerParseOptions {
  /** Used when neither the mapping nor the row names a currency. */
  readonly fallbackCurrency: CurrencyCode;
  /** Namespaces the entry ids (the owner's id), so two accounts never share one. */
  readonly idSeed: string;
  /** For the day/month order when the dates alone cannot settle it. */
  readonly country?: string | null;
  /** Overrides the mapping's `dateOrder`. */
  readonly dateOrder?: ImportDateOrder;
  /** YYYY-MM-DD; only its year is used, for two-digit years. */
  readonly today?: string;
  /** Stop after this many rows past the header (a live preview). */
  readonly limitRows?: number;
}

/** Why a row was left out. */
export type LedgerSkipReason =
  /** Between the person's own accounts. */
  | 'transfer'
  /** An opening balance, a total, a subtotal: not an entry. */
  | 'balance'
  /** A date nobody could read. */
  | 'date'
  /** An amount nobody could read. */
  | 'amount'
  /** A type label nobody recognised. */
  | 'type'
  /** Nothing paid either way. */
  | 'zero';

export type LedgerSkipCounts = Readonly<Record<LedgerSkipReason, number>>;

export type LedgerParseFailure = 'empty' | 'too_many_rows' | 'unknown_layout';

export interface LedgerParsed {
  readonly ok: true;
  readonly rows: readonly LedgerRow[];
  /** Transfers between the person's own accounts: counted, not imported. */
  readonly transfers: number;
  /** Rows with a type, date or amount nobody could read, or nothing paid: counted, not imported. */
  readonly unrecognised: number;
  readonly skipped: LedgerSkipCounts;
  /** 1-based line numbers of the first unreadable rows, for the preview. */
  readonly unreadableLines: readonly number[];
  /** Earliest and latest date, or null with no rows. */
  readonly dateRange: { readonly from: string; readonly to: string } | null;
  /** The currency most entries are in. */
  readonly currency: CurrencyCode;
  /** The day/month order the text dates were read in. */
  readonly dateOrder: ImportDateOrder | null;
  /** The order was a guess from the country: the dates alone could go either way. */
  readonly dateOrderGuessed: boolean;
}

export type LedgerParse =
  LedgerParsed | { readonly ok: false; readonly reason: LedgerParseFailure };

/** For a live preview: each of the first rows, read or left out and why. */
export type LedgerPreviewRow =
  | { readonly line: number; readonly ok: true; readonly row: LedgerRow }
  | { readonly line: number; readonly ok: false; readonly reason: LedgerSkipReason };

const UNREADABLE_SAMPLE = 20;

function at(row: readonly LedgerCell[], index: number | null): LedgerCell {
  return index === null ? undefined : row[index];
}

function hasText(row: readonly LedgerCell[]): boolean {
  return row.some((cell) => ledgerCellText(cell) !== '');
}

/** The decimal style of the amount columns, read from their text cells. */
function decimalFor(
  rows: readonly (readonly LedgerCell[])[],
  mapping: LedgerMapping,
): DecimalStyle | 'auto' {
  if (mapping.decimal) return mapping.decimal;
  const columns = [mapping.amount, mapping.debit, mapping.credit].filter(
    (index): index is number => index !== null,
  );
  const texts: string[] = [];
  for (let r = mapping.headerRow + 1; r < rows.length && texts.length < 5000; r += 1) {
    for (const index of columns) {
      const cell = rows[r]![index];
      if (typeof cell === 'string' && cell.trim() !== '') texts.push(cell);
    }
  }
  if (texts.length === 0) return 'auto';
  const detected = detectDecimalStyle(texts);
  return detected.ambiguous ? 'auto' : detected.style;
}

interface Pending {
  readonly line: number;
  readonly kind: TxnKind;
  readonly amount: bigint;
  readonly currency: CurrencyCode;
  readonly cells: readonly LedgerCell[];
  /** The date when the cell was a real date; else the index into the date texts. */
  readonly iso: string | null;
  readonly textIndex: number;
}

type Outcome =
  | { readonly t: 'silent' }
  | { readonly t: 'skip'; readonly reason: LedgerSkipReason }
  | { readonly t: 'entry'; readonly pending: Omit<Pending, 'line' | 'iso' | 'textIndex'> };

/**
 * Read the file a slice at a time. Yields the number of rows handled so far
 * every {@link LEDGER_PARSE_STEP} rows; returns the result. Never throws.
 */
export function* ledgerParseSteps(
  rows: readonly (readonly LedgerCell[])[],
  mapping: LedgerMapping,
  options: LedgerParseOptions,
): Generator<number, LedgerParse, void> {
  if (!rows.some(hasText)) return { ok: false, reason: 'empty' };
  if (ledgerMappingGaps(mapping).length > 0) return { ok: false, reason: 'unknown_layout' };

  const mm = mapping.mm ?? null;
  const decimal = decimalFor(rows, mapping);
  const skipped: Record<LedgerSkipReason, number> = {
    transfer: 0,
    balance: 0,
    date: 0,
    amount: 0,
    type: 0,
    zero: 0,
  };
  const unreadableLines: number[] = [];
  const skip = (reason: LedgerSkipReason, line: number): void => {
    skipped[reason] += 1;
    if (reason !== 'transfer' && reason !== 'balance' && unreadableLines.length < UNREADABLE_SAMPLE)
      unreadableLines.push(line);
  };

  const currencyOf = (row: readonly LedgerCell[]): CurrencyCode => {
    if (mapping.fixedCurrency) return mapping.fixedCurrency;
    const named = ledgerCellText(at(row, mapping.currency)).toUpperCase();
    return isCurrencyCode(named) ? (named as CurrencyCode) : options.fallbackCurrency;
  };

  const classify = (row: readonly LedgerCell[]): Outcome => {
    const typeText = ledgerCellText(at(row, mapping.type));
    const typed = mapping.type === null ? null : ledgerEntryType(typeText);
    const dateCell = at(row, mapping.date);
    const dateText = ledgerCellText(dateCell);

    if (mm) {
      if (typed === null) {
        // A row with no date and no type is a heading, subtotal or footer, not
        // an entry anybody would miss; a dated row with an unknown type is one.
        return dateText !== '' && /\d/.test(dateText)
          ? { t: 'skip', reason: 'type' }
          : { t: 'silent' };
      }
    } else {
      const amountCells = [mapping.amount, mapping.debit, mapping.credit].map((index) =>
        ledgerCellText(at(row, index)),
      );
      const hasAmount = amountCells.some((text) => text !== '');
      if (dateText === '' && !hasAmount) return { t: 'silent' };
      const words = [
        dateText,
        typeText,
        ledgerCellText(at(row, mapping.category)),
        ...mapping.notes.map((index) => ledgerCellText(at(row, index))),
      ];
      if (words.some(isBalanceText)) return { t: 'skip', reason: 'balance' };
      if (dateText === '') return { t: 'skip', reason: 'balance' };
    }

    const flow = mapping.accountsOutIn ?? null;
    const outAccount = flow ? ledgerCellText(at(row, flow.out)) : '';
    const inAccount = flow ? ledgerCellText(at(row, flow.in)) : '';
    if (
      typed === 'transfer' ||
      (outAccount !== '' && inAccount !== '') ||
      TRUTHY.has(foldLabel(ledgerCellText(at(row, mapping.transfer)))) ||
      (!mm &&
        (TRANSFER_CATEGORY.test(ledgerCellText(at(row, mapping.category))) ||
          TRANSFER_NOTE.test(ledgerCellText(at(row, mapping.notes[0] ?? null)))))
    ) {
      return { t: 'skip', reason: 'transfer' };
    }
    let currency = currencyOf(row);
    let kind: TxnKind;
    let amount: bigint;
    if (mapping.amount !== null) {
      let read = readAmount(at(row, mapping.amount), currency, decimal);
      if (mm && (read === null || read.minor === 0n) && mm.altAmount !== null) {
        // The currency-coded column is the one to trust; when a row leaves it
        // empty, the original "Amount" (a string like "7000.0") and its
        // Currency stand in.
        const named = ledgerCellText(at(row, mapping.currency)).toUpperCase();
        const own = isCurrencyCode(named) ? (named as CurrencyCode) : currency;
        const original = readAmount(at(row, mm.altAmount), own, 'auto');
        if (original !== null && original.minor !== 0n) {
          read = original;
          currency = own;
        }
      }
      if (read === null) return { t: 'skip', reason: 'amount' };
      if (read.minor === 0n) return { t: 'skip', reason: mm ? 'amount' : 'zero' };
      if (!mapping.fixedCurrency && mapping.currency === null && read.currency) {
        currency = read.currency;
      }
      amount = abs(read.minor);
      if (typed === 'expense' || typed === 'income') kind = typed;
      else if (outAccount !== '') kind = 'expense';
      else if (inAccount !== '') kind = 'income';
      // A type label nobody recognises is never guessed past.
      else if (typeText !== '' && mapping.type !== null) return { t: 'skip', reason: 'type' };
      else if (mapping.sign === 'allExpense') kind = 'expense';
      else if (mapping.sign === 'allIncome') kind = 'income';
      else if (mapping.sign === 'negativeIsExpense') kind = read.minor < 0n ? 'expense' : 'income';
      else kind = read.minor < 0n ? 'income' : 'expense';
    } else {
      const outText = ledgerCellText(at(row, mapping.debit));
      const inText = ledgerCellText(at(row, mapping.credit));
      const out = outText === '' ? null : readAmount(at(row, mapping.debit), currency, decimal);
      const inn = inText === '' ? null : readAmount(at(row, mapping.credit), currency, decimal);
      if ((outText !== '' && out === null) || (inText !== '' && inn === null)) {
        return { t: 'skip', reason: 'amount' };
      }
      if (out === null && inn === null) return { t: 'skip', reason: 'amount' };
      const named = out?.currency ?? inn?.currency ?? null;
      if (!mapping.fixedCurrency && mapping.currency === null && named) currency = named;
      // Paid out is an expense whichever sign the app wrote it with; a row with
      // both is the difference.
      const net = abs(inn?.minor ?? 0n) - abs(out?.minor ?? 0n);
      if (net === 0n) return { t: 'skip', reason: 'zero' };
      kind = typed === 'expense' || typed === 'income' ? typed : net < 0n ? 'expense' : 'income';
      amount = abs(net);
    }
    return { t: 'entry', pending: { kind, amount, currency, cells: row } };
  };

  const pending: Pending[] = [];
  const texts: string[] = [];
  const preview: { line: number; outcome: Outcome; index: number }[] = [];
  let entries = 0;
  const first = mapping.headerRow + 1;
  const last =
    options.limitRows === undefined
      ? rows.length
      : Math.min(rows.length, first + options.limitRows);

  for (let r = first; r < last; r += 1) {
    if ((r - first) % LEDGER_PARSE_STEP === LEDGER_PARSE_STEP - 1) yield r - first + 1;
    const row = rows[r]!;
    if (!hasText(row)) continue;
    const outcome = classify(row);
    if (options.limitRows !== undefined && outcome.t !== 'silent') {
      preview.push({ line: r + 1, outcome, index: outcome.t === 'entry' ? pending.length : -1 });
    }
    if (outcome.t === 'silent') continue;
    entries += 1;
    if (entries > LEDGER_MAX_ROWS) return { ok: false, reason: 'too_many_rows' };
    if (outcome.t === 'skip') {
      skip(outcome.reason, r + 1);
      continue;
    }
    const dateCell = at(row, mapping.date);
    let iso: string | null = null;
    let textIndex = -1;
    if (typeof dateCell === 'number' && /^(?:19|20)\d{6}$/.test(String(dateCell))) {
      // AndroMoney's 20240131, read by a spreadsheet as a number.
      textIndex = texts.length;
      texts.push(String(dateCell));
    } else if (typeof dateCell === 'number') iso = excelSerialToIso(dateCell);
    else if (dateCell instanceof Date)
      iso = Number.isNaN(dateCell.getTime()) ? null : localIso(dateCell);
    else {
      textIndex = texts.length;
      texts.push(ledgerCellText(dateCell));
    }
    pending.push({ ...outcome.pending, line: r + 1, iso, textIndex });
  }

  if (mm && entries === 0) {
    // Nothing in the type column read as a type: the layout guess was wrong.
    return { ok: false, reason: 'unknown_layout' };
  }

  const resolved = resolveDates(texts, {
    allowSerial: true,
    country: options.country,
    order: options.dateOrder ?? mapping.dateOrder ?? undefined,
    today: options.today,
  });

  const out: LedgerRow[] = [];
  const byPending = new Map<number, LedgerRow | LedgerSkipReason>();
  const occurrences = new Map<string, number>();
  const ids = new Set<string>();
  const currencyCount = new Map<CurrencyCode, number>();
  let from: string | null = null;
  let to: string | null = null;

  for (let index = 0; index < pending.length; index += 1) {
    if (index % LEDGER_PARSE_STEP === LEDGER_PARSE_STEP - 1) yield last - first;
    const entry = pending[index]!;
    const date = entry.textIndex >= 0 ? resolved.cells[entry.textIndex]!.iso : entry.iso;
    if (!date) {
      skip('date', entry.line);
      byPending.set(index, 'date');
      continue;
    }
    const category = ledgerLabelText(at(entry.cells, mapping.category));
    const subcategory = ledgerLabelText(at(entry.cells, mapping.subcategory));
    const flow = mapping.accountsOutIn ?? null;
    const account = flow
      ? ledgerLabelText(at(entry.cells, flow.out)) || ledgerLabelText(at(entry.cells, flow.in))
      : ledgerLabelText(at(entry.cells, mapping.account));
    const [noteColumn, ...detailColumns] = mapping.notes;
    const note = ledgerCellText(at(entry.cells, noteColumn ?? null));
    const description = detailColumns
      .map((column) => ledgerCellText(at(entry.cells, column)))
      .filter((text) => text !== '')
      .join(' · ');
    const reimbursable =
      mapping.reimbursable === null
        ? undefined
        : TRUTHY.has(foldLabel(ledgerCellText(at(entry.cells, mapping.reimbursable))));

    const key = [
      date,
      entry.kind,
      entry.amount.toString(),
      entry.currency,
      category,
      subcategory,
      note,
      description,
      account,
    ].join('\u001f');
    const seen = occurrences.get(key) ?? 0;
    occurrences.set(key, seen + 1);
    const prefix = `${mapping.idPrefix}:${options.idSeed}:${key}#${seen}`;
    let id = deterministicId(prefix);
    // The hash is 128 bits from four 32-bit passes; on the off chance two rows
    // still meet, the later one is salted rather than lost.
    for (let salt = 1; ids.has(id); salt += 1) id = deterministicId(`${prefix}~${salt}`);
    ids.add(id);

    const row: LedgerRow = {
      line: entry.line,
      date,
      kind: entry.kind,
      amount: entry.amount,
      currency: entry.currency,
      category,
      subcategory,
      account,
      note,
      description,
      ...(reimbursable === undefined ? {} : { reimbursable }),
      id,
    };
    out.push(row);
    byPending.set(index, row);
    currencyCount.set(entry.currency, (currencyCount.get(entry.currency) ?? 0) + 1);
    if (from === null || date < from) from = date;
    if (to === null || date > to) to = date;
  }

  let currency = mapping.fixedCurrency ?? options.fallbackCurrency;
  let most = 0;
  for (const [code, count] of currencyCount) {
    if (count > most) {
      most = count;
      currency = code;
    }
  }

  const result: LedgerParsed & { preview?: LedgerPreviewRow[] } = {
    ok: true,
    rows: out,
    transfers: skipped.transfer,
    unrecognised: skipped.date + skipped.amount + skipped.type + skipped.zero,
    skipped,
    unreadableLines: [...unreadableLines].sort((a, b) => a - b),
    dateRange: from && to ? { from, to } : null,
    currency,
    dateOrder: resolved.order,
    dateOrderGuessed: texts.length > 0 && resolved.ambiguous,
  };
  if (options.limitRows !== undefined) {
    result.preview = preview.map(({ line, outcome, index }): LedgerPreviewRow => {
      if (outcome.t === 'skip') return { line, ok: false, reason: outcome.reason };
      const read = byPending.get(index);
      return typeof read === 'object'
        ? { line, ok: true, row: read }
        : { line, ok: false, reason: read ?? 'date' };
    });
  }
  return result;
}

/** Read the whole file in one go. Never throws. */
export function parseLedgerRows(
  rows: readonly (readonly LedgerCell[])[],
  mapping: LedgerMapping,
  options: LedgerParseOptions,
): LedgerParse {
  const steps = ledgerParseSteps(rows, mapping, options);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/**
 * The first rows as they would import, for the mapping screen's live preview.
 * The day/month order is settled from the whole column first, so the preview
 * reads the dates exactly as the import will.
 */
export function previewLedgerRows(
  rows: readonly (readonly LedgerCell[])[],
  mapping: LedgerMapping,
  options: Omit<LedgerParseOptions, 'limitRows'>,
  limit = 8,
): { readonly rows: readonly LedgerPreviewRow[]; readonly dateOrder: ImportDateOrder | null } {
  if (ledgerMappingGaps(mapping).length > 0) return { rows: [], dateOrder: null };
  const order =
    options.dateOrder ?? mapping.dateOrder ?? ledgerDateOrder(rows, mapping, options).order;
  const parsed = parseLedgerRows(rows, mapping, {
    ...options,
    dateOrder: order ?? undefined,
    // Enough rows past headings and skipped ones to show `limit` of them.
    limitRows: limit * 4,
  }) as LedgerParse & { preview?: LedgerPreviewRow[] };
  if (!parsed.ok) return { rows: [], dateOrder: order ?? null };
  return { rows: (parsed.preview ?? []).slice(0, limit), dateOrder: order ?? null };
}

/**
 * How the date column reads: the day/month order, and whether the dates alone
 * could not settle it (worth asking the person).
 */
export function ledgerDateOrder(
  rows: readonly (readonly LedgerCell[])[],
  mapping: LedgerMapping,
  options: Pick<LedgerParseOptions, 'country' | 'today'>,
): { readonly order: ImportDateOrder | null; readonly ambiguous: boolean } {
  if (mapping.date === null) return { order: null, ambiguous: false };
  const texts: string[] = [];
  for (let r = mapping.headerRow + 1; r < rows.length; r += 1) {
    const cell = rows[r]![mapping.date];
    if (typeof cell === 'string' && cell.trim() !== '') texts.push(cell.trim());
  }
  if (texts.length === 0) return { order: null, ambiguous: false };
  const resolved = resolveDates(texts, {
    allowSerial: true,
    country: options.country,
    today: options.today,
  });
  return { order: resolved.order, ambiguous: resolved.ambiguous };
}

// ──────────────────────────────────────────────────────────────── headers ──

/** The header row's labels, one per column ('' for an unnamed column). */
export function ledgerHeaders(
  rows: readonly (readonly LedgerCell[])[],
  headerRow: number,
): string[] {
  const width = rows
    .slice(Math.max(0, headerRow), Math.max(0, headerRow) + 50)
    .reduce((max, row) => Math.max(max, row.length), 0);
  const header = headerRow >= 0 ? (rows[headerRow] ?? []) : [];
  return Array.from({ length: width }, (_, index) => ledgerCellText(header[index]));
}

/**
 * A short fingerprint of a header row, so a mapping the person corrected can
 * be remembered for the next file from the same app. Order matters; case,
 * spacing and punctuation do not.
 */
export function ledgerHeaderSignature(headers: readonly string[]): string {
  return deterministicId(`hdr:${headers.map(foldLabel).join('\u001f')}`).slice(0, 18);
}

/** Every column's header field, first column of a kind winning. */
export function ledgerHeaderFields(
  headers: readonly string[],
): Partial<Record<LedgerField, number>> {
  const columns: Partial<Record<LedgerField, number>> = {};
  headers.forEach((header, index) => {
    const field = ledgerFieldForHeader(header);
    if (field && columns[field] === undefined) columns[field] = index;
  });
  return columns;
}
