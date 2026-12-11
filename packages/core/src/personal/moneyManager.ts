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
 * - **Dates** may be real date cells (serial numbers) or text in either
 *   day/month order; the order is settled once for the whole column.
 * - **Amounts** are read digit by digit into minor units (ADR-003), decimal
 *   comma or point, never through float arithmetic.
 *
 * Every entry gets an id derived from what it says and how many identical
 * entries came before it in the file, so importing the same file twice finds
 * the first import's entries already there instead of writing them again.
 *
 * Pure: no React, no file reading. The phone turns the workbook into rows of
 * cells and hands them here.
 */

import { CategoryId, guessCategory } from '../category/categories';
import { deterministicId } from '../ids';
import { parseLooseAmount } from '../import/amount';
import { excelSerialToIso, resolveDates, type ImportDateOrder } from '../import/date';
import { isCurrencyCode, minorUnitExponent, type CurrencyCode } from '../money/currency';
import { importSourceCarried, MM_IMPORT_SOURCE } from './importSource';
import { INSTANT_TRANSFER } from './paymentMethod';
import { IncomeSourceId } from './sources';
import { encodeTxn, type TxnKind } from './types';

/** One cell as a spreadsheet reader hands it over. */
export type MmCell = string | number | boolean | Date | null | undefined;

/** The most entries one import takes. A decade of daily entries is ~15,000. */
export const MM_MAX_ROWS = 20_000;

/** Notes longer than this are cut; nothing in the ledger shows more. */
export const MM_NOTE_MAX = 500;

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

/** Lowercase, no spaces, dots, dashes or underscores, compatibility-folded. */
function fold(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s._\-:()]/g, '');
}

/** A `|`-separated word list, folded. */
const set = (words: string): ReadonlySet<string> => new Set(words.split('|').map(fold));

const HEADERS: Readonly<Record<Exclude<Field, 'mainAmount'>, ReadonlySet<string>>> = {
  date: set(
    'period|date|time|fecha|período|periodo|data|datum|zeitraum|période|periode|기간|날짜|期間|日付|日期|期间|период|дата|तारीख|दिनांक|अवधि|தேதி|காலம்|التاريخ|الفترة|tarih|tanggal|ngày|thờigian',
  ),
  account: set(
    'accounts|account|cuentas|cuenta|contas|conta|comptes|compte|konten|konto|conti|자산|계좌|口座|資産|账户|帳戶|资产|счета|счёт|счет|खाता|खाते|கணக்கு|கணக்குகள்|الحسابات|حساب|hesap|akun|tàikhoản',
  ),
  category: set(
    'category|categoría|categoria|catégorie|kategorie|categorie|분류|카테고리|カテゴリー|カテゴリ|分類|分类|类别|類別|категория|श्रेणी|வகை|الفئة|التصنيف|kategori|danhmục',
  ),
  subcategory: set(
    'subcategory|sub category|subcategoría|subcategoria|sous-catégorie|souscatégorie|unterkategorie|sottocategoria|소분류|하위분류|サブカテゴリー|サブカテゴリ|子分类|子分類|小分類|подкатегория|उपश्रेणी|துணை வகை|துணைவகை|الفئة الفرعية|altkategori|subkategori|danhmụccon',
  ),
  note: set(
    'note|notes|nota|notas|remarque|notiz|notizen|메모|メモ|备注|備註|笔记|заметка|примечание|नोट|टिप्पणी|குறிப்பு|ملاحظة|not|catatan|ghichú',
  ),
  amount: set(
    'amount|importe|monto|cantidad|valor|montant|betrag|importo|금액|金額|金额|сумма|राशि|रकम|தொகை|المبلغ|tutar|jumlah|sốtiền',
  ),
  type: set(
    'income/expense|income/expenses|expense/income|type|tipo|typ|тип|유형|구분|種類|类型|類型|प्रकार|வகைமை|النوع|tür|jenis|loại|ingreso/gasto|ingresos/gastos|receita/despesa|receitas/despesas|revenu/dépense|revenus/dépenses|einnahmen/ausgaben|einnahme/ausgabe|entrate/uscite|수입/지출|収入/支出|收入/支出|доход/расход|доходы/расходы|आय/व्यय|वருமானம்/செலவு|வருமானம்/செலவு|دخل/مصروف|الدخل/المصروفات|gelir/gider|pemasukan/pengeluaran|thu/chi',
  ),
  description: set(
    'description|descripción|descrição|descricao|beschreibung|descrizione|설명|内容|説明|描述|说明|описание|विवरण|விவரம்|விளக்கம்|الوصف|açıklama|deskripsi|môtả',
  ),
  currency: set(
    'currency|moneda|moeda|devise|währung|valuta|통화|화폐|通貨|货币|貨幣|币种|валюта|मुद्रा|நாணயம்|العملة|parabirimi|matauang|tiềntệ',
  ),
};

const EXPENSE_WORDS = set(
  'exp|expense|expenses|expenditure|gasto|gastos|despesa|despesas|dépense|dépenses|depense|depenses|ausgabe|ausgaben|spesa|spese|uscita|uscite|지출|支出|расход|расходы|व्यय|खर्च|செலவு|مصروف|مصروفات|نفقات|gider|pengeluaran|chi|chitiêu',
);

const INCOME_WORDS = set(
  'inc|income|incomes|ingreso|ingresos|receita|receitas|revenu|revenus|einnahme|einnahmen|entrata|entrate|수입|収入|收入|доход|доходы|आय|வருமானம்|دخل|إيراد|ايراد|gelir|pemasukan|pendapatan|thu|thunhập',
);

/** Matched as a prefix of the folded label: "Transfer-Out" folds to "transferout". */
const TRANSFER_STEMS =
  'transfer|trf|transf|traspaso|traslado|virement|überweisung|umbuchung|trasferimento|giroconto|이체|振替|转账|轉帳|转帐|перевод|स्थानांतरण|ट्रांसफर|பரிமாற்றம்|تحويل|transfert|chuyển'
    .split('|')
    .map(fold);

export type MmEntryType = 'expense' | 'income' | 'transfer';

/** What an Income/Expense cell says, or null when it is not a label we know. */
export function mmEntryType(label: string): MmEntryType | null {
  const folded = fold(label);
  if (folded === '') return null;
  if (TRANSFER_STEMS.some((stem) => folded.startsWith(stem))) return 'transfer';
  if (EXPENSE_WORDS.has(folded)) return 'expense';
  if (INCOME_WORDS.has(folded)) return 'income';
  return null;
}

function headerField(text: string): Field | null {
  const raw = text.trim();
  if (raw === '') return null;
  // The main-currency amount column is headed by the currency's code: "INR", "EUR".
  if (isCurrencyCode(raw.toUpperCase()) && raw.length === 3 && /^[A-Za-z]{3}$/.test(raw)) {
    const folded = fold(raw);
    // …unless the code is also a word we know ("not" is Turkish for note, "chi" is not a code).
    const known = (Object.keys(HEADERS) as (keyof typeof HEADERS)[]).find((field) =>
      HEADERS[field].has(folded),
    );
    return known ?? 'mainAmount';
  }
  const folded = fold(raw);
  for (const field of Object.keys(HEADERS) as (keyof typeof HEADERS)[]) {
    if (HEADERS[field].has(folded)) return field;
  }
  return null;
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

function cellText(cell: MmCell): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? '' : localIso(cell);
  return String(cell).trim();
}

/**
 * A name (category, subcategory, account) without the icon Money Manager puts
 * in front of it. The export writes "🍜 Food"-style names, and on the Android
 * build the emoji arrives mangled into a private-use character (U+F35C) plus a
 * space; either way the icon is not part of the name.
 */
function labelText(cell: MmCell): string {
  return cellText(cell)
    .replace(/\p{So}|\p{Co}|\p{Cs}|\u200d|\ufe0e|\ufe0f|\u20e3/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

function localIso(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

interface Layout {
  readonly columns: Readonly<Partial<Record<Field, number>>>;
  /** Index of the header row, or -1 when none was found. */
  readonly headerRow: number;
  /** The currency the main amount column is headed with. */
  readonly mainCurrency: CurrencyCode | null;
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
    mainCurrency = cellText(rows[best.row]![columns.mainAmount]).toUpperCase() as CurrencyCode;
  }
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
  return { columns, headerRow: best?.row ?? -1, mainCurrency };
}

/** One entry read from the file, before any category is chosen for it. */
export interface MmRow {
  /** 1-based row number in the sheet, so a message can point at it. */
  readonly line: number;
  /** YYYY-MM-DD. */
  readonly date: string;
  readonly kind: TxnKind;
  /** Positive minor units. */
  readonly amount: bigint;
  readonly currency: CurrencyCode;
  /** Money Manager's own category name; '' when the cell was blank. */
  readonly category: string;
  readonly subcategory: string;
  readonly account: string;
  readonly note: string;
  readonly description: string;
  /** The ledger id this entry is written under; the same on every import of the file. */
  readonly id: string;
}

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

export type MmParseFailure = 'empty' | 'too_many_rows' | 'unknown_layout';

export type MmParse =
  | {
      readonly ok: true;
      readonly rows: readonly MmRow[];
      /** Transfers between the person's own accounts: counted, not imported. */
      readonly transfers: number;
      /** Rows with a type, date or amount nobody could read: counted, not imported. */
      readonly unrecognised: number;
      /** Earliest and latest date, or null with no rows. */
      readonly dateRange: { readonly from: string; readonly to: string } | null;
      /** The currency most entries are in. */
      readonly currency: CurrencyCode;
      /** The day/month order the text dates were read in, when it was a guess. */
      readonly dateOrderGuessed: boolean;
    }
  | { readonly ok: false; readonly reason: MmParseFailure };

function amountOf(cell: MmCell, currency: CurrencyCode): bigint | null {
  if (typeof cell === 'number') {
    if (!Number.isFinite(cell)) return null;
    // A number cell is a float already; fix it to the currency's places as text
    // and read that, so the bigint never comes from float arithmetic.
    const text = Math.abs(cell).toFixed(minorUnitExponent(currency));
    if (/e/i.test(text)) return null;
    const read = parseLooseAmount(text, currency, 'dot');
    return read.ok ? read.minor : null;
  }
  const text = cellText(cell);
  if (text === '') return null;
  const read = parseLooseAmount(text, currency);
  return read.ok ? (read.minor < 0n ? -read.minor : read.minor) : null;
}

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
  const nonEmpty = rows.some((row) => row.some((cell) => cellText(cell) !== ''));
  if (!nonEmpty) return { ok: false, reason: 'empty' };

  const layout = findLayout(rows);
  const col = layout.columns;
  if (col.type === undefined || col.mainAmount === undefined || col.date === undefined) {
    return { ok: false, reason: 'unknown_layout' };
  }
  const at = (row: readonly MmCell[], field: Field): MmCell => {
    const index = col[field];
    return index === undefined ? undefined : row[index];
  };

  interface Pending {
    readonly line: number;
    readonly kind: TxnKind;
    readonly cells: readonly MmCell[];
    /** The date when the cell was a real date; else the index into `texts`. */
    readonly iso: string | null;
    readonly textIndex: number;
  }
  const pending: Pending[] = [];
  const texts: string[] = [];
  let transfers = 0;
  let unrecognised = 0;
  let typed = 0;

  for (let r = layout.headerRow + 1; r < rows.length; r += 1) {
    const row = rows[r]!;
    if (!row.some((cell) => cellText(cell) !== '')) continue;
    const type = mmEntryType(cellText(at(row, 'type')));
    const dateCell = at(row, 'date');
    if (type === null) {
      // A row with no date and no type is a heading, subtotal or footer, not an
      // entry anybody would miss; a dated row with an unknown type is one.
      const dateText = cellText(dateCell);
      if (dateText !== '' && /\d/.test(dateText)) unrecognised += 1;
      continue;
    }
    typed += 1;
    if (typed > MM_MAX_ROWS) return { ok: false, reason: 'too_many_rows' };
    if (type === 'transfer') {
      transfers += 1;
      continue;
    }
    let iso: string | null = null;
    let textIndex = -1;
    if (typeof dateCell === 'number') iso = excelSerialToIso(dateCell);
    else if (dateCell instanceof Date)
      iso = Number.isNaN(dateCell.getTime()) ? null : localIso(dateCell);
    else {
      textIndex = texts.length;
      texts.push(cellText(dateCell));
    }
    pending.push({ line: r + 1, kind: type, cells: row, iso, textIndex });
  }

  if (typed === 0) {
    // Nothing in the type column read as a type: the layout guess was wrong.
    return { ok: false, reason: 'unknown_layout' };
  }

  const resolved = resolveDates(texts, {
    allowSerial: true,
    country: options.country,
    order: options.dateOrder,
    today: options.today,
  });

  const out: MmRow[] = [];
  const occurrences = new Map<string, number>();
  const ids = new Set<string>();
  const currencyCount = new Map<CurrencyCode, number>();
  let from: string | null = null;
  let to: string | null = null;

  for (const entry of pending) {
    const date = entry.textIndex >= 0 ? resolved.cells[entry.textIndex]!.iso : entry.iso;
    if (!date) {
      unrecognised += 1;
      continue;
    }
    let currency: CurrencyCode = layout.mainCurrency ?? options.fallbackCurrency;
    if (!layout.mainCurrency) {
      const named = cellText(at(entry.cells, 'currency')).toUpperCase();
      if (isCurrencyCode(named)) currency = named as CurrencyCode;
    }
    let amount = amountOf(at(entry.cells, 'mainAmount'), currency);
    // The currency-coded column is the one to trust; when a row leaves it empty,
    // the original "Amount" (a string like "7000.0") and its Currency stand in.
    if ((amount === null || amount === 0n) && layout.mainCurrency && col.amount !== undefined) {
      const named = cellText(at(entry.cells, 'currency')).toUpperCase();
      const own = isCurrencyCode(named) ? (named as CurrencyCode) : currency;
      const original = amountOf(at(entry.cells, 'amount'), own);
      if (original !== null && original !== 0n) {
        amount = original;
        currency = own;
      }
    }
    if (amount === null || amount === 0n) {
      unrecognised += 1;
      continue;
    }
    const category = labelText(at(entry.cells, 'category'));
    const subcategory = labelText(at(entry.cells, 'subcategory'));
    const account = labelText(at(entry.cells, 'account'));
    const note = cellText(at(entry.cells, 'note'));
    const description = cellText(at(entry.cells, 'description'));

    const key = [
      date,
      entry.kind,
      amount.toString(),
      currency,
      category,
      subcategory,
      note,
      description,
      account,
    ].join('\u001f');
    const seen = occurrences.get(key) ?? 0;
    occurrences.set(key, seen + 1);
    let id = deterministicId(`mm:${options.idSeed}:${key}#${seen}`);
    // The hash is 128 bits from four 32-bit passes; on the off chance two rows
    // still meet, the later one is salted rather than lost.
    for (let salt = 1; ids.has(id); salt += 1) {
      id = deterministicId(`mm:${options.idSeed}:${key}#${seen}~${salt}`);
    }
    ids.add(id);

    out.push({
      line: entry.line,
      date,
      kind: entry.kind,
      amount,
      currency,
      category,
      subcategory,
      account,
      note,
      description,
      id,
    });
    currencyCount.set(currency, (currencyCount.get(currency) ?? 0) + 1);
    if (from === null || date < from) from = date;
    if (to === null || date > to) to = date;
  }

  let currency = layout.mainCurrency ?? options.fallbackCurrency;
  let most = 0;
  for (const [code, count] of currencyCount) {
    if (count > most) {
      most = count;
      currency = code;
    }
  }

  return {
    ok: true,
    rows: out,
    transfers,
    unrecognised,
    dateRange: from && to ? { from, to } : null,
    currency,
    dateOrderGuessed: texts.length > 0 && resolved.ambiguous,
  };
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
        // Marks the entry as imported: the server counts these for the switcher bonus.
        carried: importSourceCarried(MM_IMPORT_SOURCE),
      }),
    });
  }
  return { records, skipped };
}
