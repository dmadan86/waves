'use client';

import { useId, useRef, useState } from 'react';

import {
  CalcLayout,
  Hero,
  Rows,
  Tiles,
  headingText,
  hintText,
  labelText,
  quiet,
} from '@/components/calc-ui';
import { money } from '@/lib/calc-format';
import type { SplitwiseBook, SplitwiseFile } from '@/lib/splitwise-csv';

/* Reads a Splitwise export in the browser. The file is never sent anywhere. */

const MAX_FILE = 5 * 1024 * 1024;

/** Made up, so the page can be tried without a file. */
const SAMPLE = `Date,Description,Category,Cost,Currency,Ana,Ben,Cy
2026-05-01,Rent,Rent,1500.00,USD,1000.00,-500.00,-500.00
2026-05-04,Groceries,Groceries,90.00,USD,-30.00,60.00,-30.00
2026-05-12,Internet,TV/Phone/Internet,60.00,USD,-20.00,-20.00,40.00
2026-05-28,Ben paid Ana,Payment,400.00,USD,-400.00,400.00,0.00
2026-06-01,Rent,Rent,1500.00,USD,1000.00,-500.00,-500.00
2026-06-09,"Dinner, birthday",Dining out,120.00,USD,-40.00,-40.00,80.00
2026-06-15,Electricity,Electricity,75.00,USD,-25.00,50.00,-25.00
`;

const monthName = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

function Book({ book, people, from }: { book: SplitwiseBook; people: string[]; from: string }) {
  const id = useId();
  const total = useRef<HTMLParagraphElement>(null);
  const m = (n: number) => money(n, book.currency);
  const top = book.categories.slice(0, 8);
  const rest = book.categories.slice(8).reduce((a, c) => a + c[1], 0);
  const bars = (rows: [string, number][]) => rows.map(([k, v]) => ({ k, v: m(v), part: v }));
  return (
    <section aria-labelledby={id} className="calc-panel min-w-0 p-4 sm:p-7">
      <Hero
        id={id}
        label="Total spent"
        value={m(book.spent)}
        sub={`${book.count} ${book.count === 1 ? 'expense' : 'expenses'}, and ${book.payments} ${book.payments === 1 ? 'payment' : 'payments'} between people. From ${from}.`}
        valueRef={total}
      />
      <div className="grid gap-x-10 min-[801px]:grid-cols-2">
        <Rows
          section={{
            title: 'Balance per person',
            rows: people.map((p, i) => {
              const v = book.balances[i];
              return { k: p, v: v === 0 ? 'even' : v > 0 ? `is owed ${m(v)}` : `owes ${m(-v)}` };
            }),
          }}
        />
        {top.length ? (
          <Rows
            section={{
              title: 'By category',
              rows: bars(rest ? [...top, ['Everything else', rest]] : top),
            }}
          />
        ) : null}
        {book.months.length ? (
          <Rows
            section={{
              title: 'By month',
              rows: bars(book.months.map(([k, v]) => [monthName(k), v])),
            }}
          />
        ) : null}
      </div>
      {book.biggest.length ? (
        <div
          role="region"
          aria-labelledby={`${id}-t`}
          tabIndex={0}
          className="mt-6 overflow-x-auto rounded-[14px] border border-line"
        >
          <table className="w-full text-[0.95rem]">
            <caption id={`${id}-t`} className="px-4 pt-3 pb-2 text-start font-semibold text-ink">
              Biggest expenses
            </caption>
            <thead>
              <tr className="border-y border-line text-[0.8rem] text-ink-2">
                <th scope="col" className="px-4 py-2 text-start font-medium">
                  What
                </th>
                <th scope="col" className="px-2 py-2 text-start font-medium">
                  Date
                </th>
                <th scope="col" className="px-4 py-2 text-end font-medium">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {book.biggest.map((b, i) => (
                <tr key={i} className="border-b border-line text-ink last:border-0">
                  <th
                    scope="row"
                    className="min-w-32 px-4 py-2.5 text-start font-medium break-words"
                  >
                    <bdi>{b.what || 'Expense'}</bdi>
                  </th>
                  <td className="px-2 whitespace-nowrap tabular-nums">{b.date}</td>
                  <td className="px-4 text-end font-semibold whitespace-nowrap tabular-nums">
                    <bdi>{m(b.amount)}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

export function SplitwiseViewer() {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ data: SplitwiseFile; name: string } | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [code, setCode] = useState('');
  // Counts the files picked, so a slow earlier one cannot replace a later one.
  const latest = useRef(0);
  const books = file?.data.books ?? [];
  const book = books.find((b) => b.currency === code) ?? books[0];

  const clear = () => {
    latest.current++;
    setFile(null);
    setError('');
    setStatus('');
    input.current!.value = '';
  };

  const show = async (read: () => string | Promise<string>, name: string) => {
    const mine = ++latest.current;
    setFile(null);
    setError('');
    setStatus('Reading the file.');
    try {
      const [text, { readSplitwise }] = await Promise.all([read(), import('@/lib/splitwise-csv')]);
      if (mine !== latest.current) return;
      setStatus('');
      const data = readSplitwise(text);
      if (!data) {
        setError(
          'This does not look like a Splitwise export in English. The first line should be Date, Description, Category, Cost and Currency, then one column for each person. In Splitwise, open the group and choose Export as spreadsheet, then try that file without editing it.',
        );
      } else if (!data.books.length) {
        setError(
          data.skipped
            ? `None of the ${data.skipped} rows could be read. Dates should look like 2026-05-01. Try exporting the group again.`
            : 'There are no expenses in this file.',
        );
      } else {
        setFile({ data, name });
        setCode(data.books[0].currency);
        setStatus(`${name} opened.`);
      }
    } catch {
      if (mine !== latest.current) return;
      setStatus('');
      setError('This file could not be read. Try exporting it again.');
    }
  };

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_FILE) {
      clear();
      setError('This file is over 5 MB. Export one group at a time.');
      return;
    }
    void show(() => f.text(), f.name);
  };

  return (
    <CalcLayout full>
      <section aria-labelledby={`${id}-h`} className="calc-panel min-w-0 p-4 sm:p-7">
        <h2 id={`${id}-h`} className={headingText}>
          Choose your file
        </h2>
        <label htmlFor={id} className={`${labelText} mt-3`}>
          Splitwise CSV file
        </label>
        <input
          ref={input}
          id={id}
          type="file"
          accept=".csv,text/csv"
          aria-describedby={`${id}-n`}
          aria-invalid={error ? true : undefined}
          className="mt-2 block w-full min-w-0 text-[1rem] text-ink-2 file:me-3 file:h-12 file:cursor-pointer file:rounded-[12px] file:border-0 file:bg-[var(--calc-action)] file:px-4 file:text-[0.95rem] file:font-semibold file:text-[var(--calc-action-ink)]"
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <p id={`${id}-n`} className={`${hintText} mt-2`}>
          It is read on your device and never uploaded. Not affiliated with Splitwise.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className={quiet}
            onClick={() => {
              clear();
              void show(() => SAMPLE, 'a made-up sample');
            }}
          >
            Try a sample
          </button>
          {file || error ? (
            <button type="button" className={quiet} onClick={clear}>
              {file ? 'Clear data' : 'Start again'}
            </button>
          ) : null}
        </div>
        <p role="alert" className="mt-3 text-[0.95rem] leading-relaxed text-ink empty:hidden">
          {error}
        </p>
        <p role="status" className="sr-only">
          {status}
        </p>
        {books.length > 1 ? (
          <Tiles
            legend="Currency"
            value={book.currency}
            onChange={setCode}
            options={books.map((b) => [b.currency, b.currency])}
          />
        ) : null}
        {file?.data.skipped ? (
          <p className="mt-3 text-[0.9rem] text-ink">
            {file.data.skipped} {file.data.skipped === 1 ? 'row' : 'rows'} could not be read and{' '}
            {file.data.skipped === 1 ? 'is' : 'are'} not counted below.
          </p>
        ) : null}
      </section>
      {file && book ? <Book book={book} people={file.data.people} from={file.name} /> : null}
    </CalcLayout>
  );
}
