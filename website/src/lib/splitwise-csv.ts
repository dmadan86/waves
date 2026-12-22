/*
 * Reads a Splitwise group export for the viewer at /tools/splitwise-viewer. The
 * website has no @waves/* imports, so this is a small reader for looking at a
 * file; the app's importer (packages/core/src/import) is the one that moves data.
 *
 * Columns: Date, Description, Category, Cost, Currency, then one per person
 * holding what they paid minus what they owed on that row.
 */

import { currencyDigits, parseMinor } from './split-math.ts';

export interface SplitwiseBook {
  currency: string;
  /** Shared spending; "Payment" rows are settle-ups and are not counted. */
  spent: number;
  count: number;
  payments: number;
  /** Largest first. */
  categories: [string, number][];
  /** YYYY-MM, oldest first. */
  months: [string, number][];
  biggest: { date: string; what: string; amount: number }[];
  /** Per person, in column order. Positive means they are owed. */
  balances: number[];
}

export interface SplitwiseFile {
  people: string[];
  books: SplitwiseBook[];
  /** Rows with a date that could not be read, so the page can say so. */
  skipped: number;
}

/** RFC 4180 rows: quoted fields may hold commas, line breaks and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (s[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field.trim());
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      rows.push([...row, field.trim()]);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field.trim()]);
  return rows.filter((r) => r.some(Boolean));
}

function signedMinor(text: string, digits: number): number | null {
  const negative = text.startsWith('-');
  const v = parseMinor(negative ? text.slice(1) : text, digits);
  return v === null ? null : negative ? -v : v;
}

/** Null when the file is not a Splitwise export. */
export function readSplitwise(text: string): SplitwiseFile | null {
  const [header, ...rows] = parseCsv(text);
  const expected = ['date', 'description', 'category', 'cost', 'currency'];
  if (!header || header.length < 6 || expected.some((h, i) => header[i].toLowerCase() !== h))
    return null;

  const people = header.slice(5);
  const books = new Map<
    string,
    Omit<SplitwiseBook, 'categories' | 'months'> & {
      cats: Map<string, number>;
      mons: Map<string, number>;
    }
  >();
  let skipped = 0;

  for (const r of rows) {
    const [date, what, category, cost, code] = r;
    // The closing "Total balance" row would double every balance. Its label can be in either
    // column; an expense that happens to have that name still has a category and a cost.
    if (
      /^total balance$/i.test(date) ||
      (/^total balance$/i.test(what ?? '') && !category && !cost)
    )
      continue;
    const currency = (code ?? '').toUpperCase();
    const digits = currencyDigits(currency);
    const amount = parseMinor(cost ?? '', digits);
    const nets = people.map((_, i) => (r[5 + i] ? signedMinor(r[5 + i], digits) : 0));
    if (
      !/^\d{4}-\d{2}-\d{2}/.test(date) ||
      !/^[A-Z]{3}$/.test(currency) ||
      amount === null ||
      nets.some((v) => v === null)
    ) {
      skipped++;
      continue;
    }
    let b = books.get(currency);
    if (!b) {
      b = {
        currency,
        spent: 0,
        count: 0,
        payments: 0,
        biggest: [],
        balances: people.map(() => 0),
        cats: new Map(),
        mons: new Map(),
      };
      books.set(currency, b);
    }
    nets.forEach((v, i) => (b.balances[i] += v as number));
    if (category.toLowerCase() === 'payment') {
      b.payments++;
      continue;
    }
    b.spent += amount;
    b.count++;
    b.biggest.push({ date: date.slice(0, 10), what, amount });
    const cat = category || 'No category';
    const month = date.slice(0, 7);
    b.cats.set(cat, (b.cats.get(cat) ?? 0) + amount);
    b.mons.set(month, (b.mons.get(month) ?? 0) + amount);
  }

  return {
    people,
    skipped,
    books: [...books.values()]
      .map(({ cats, mons, ...b }) => ({
        ...b,
        biggest: b.biggest.sort((x, y) => y.amount - x.amount).slice(0, 5),
        categories: [...cats].sort((x, y) => y[1] - x[1]),
        months: [...mons].sort((x, y) => (x[0] < y[0] ? -1 : 1)),
      }))
      .sort((x, y) => y.count - x.count),
  };
}
