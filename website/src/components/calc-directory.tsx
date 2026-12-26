'use client';

import Link from 'next/link';
import { useDeferredValue, useState } from 'react';

import { field, labelText, quiet } from '@/components/calc-ui';
import { Search } from '@/components/icons';

export interface DirectoryGroup {
  title: string;
  /** `text` is what a search looks through, already in lower case. */
  items: { slug: string; name: string; intro: string; text: string; art: React.ReactNode }[];
}

/**
 * Every calculator as a plain link, with a search box and one filter per group on top. The filters
 * only hide links on this page: they are not in the address, so there are no extra pages to index.
 */
export function CalcDirectory({ groups }: { groups: DirectoryGroup[] }) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  // The box answers at once; the list catches up a moment later on a slow phone.
  const words = useDeferredValue(query).toLowerCase().split(/\s+/).filter(Boolean);
  const shown = groups
    .filter((g) => !group || g.title === group)
    .map((g) => ({ ...g, items: g.items.filter((c) => words.every((w) => c.text.includes(w))) }))
    .filter((g) => g.items.length);
  const count = shown.reduce((n, g) => n + g.items.length, 0);
  const filtered = Boolean(words.length || group);
  const reset = () => {
    setQuery('');
    setGroup('');
    // The button that was pressed is about to go; keep the keyboard on the page.
    document.getElementById('calc-search')!.focus();
  };

  return (
    <div>
      <div className="calc-panel p-4 sm:p-5">
        <label htmlFor="calc-search" className={labelText}>
          Search calculators
        </label>
        <div className="relative mt-1.5">
          <Search className="pointer-events-none absolute inset-y-0 start-3.5 my-auto h-5 w-5 text-ink-2" />
          <input
            id="calc-search"
            type="search"
            autoComplete="off"
            placeholder="Rent, trip, tip…"
            className={`${field} border-line ps-11`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div role="group" aria-label="Show" className="mt-3 flex flex-wrap gap-2">
          {['', ...groups.map((g) => g.title)].map((title) => (
            <button
              key={title}
              type="button"
              aria-pressed={group === title}
              className="min-h-11 rounded-full border border-line bg-paper px-4 text-[0.9rem] font-medium text-ink hover:bg-chip aria-pressed:border-accent aria-pressed:bg-accent-wash aria-pressed:text-blue"
              onClick={() => setGroup(title)}
            >
              {title || 'All'}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 flex min-h-11 items-center justify-between gap-3">
        <p role="status" className="text-[0.9rem] text-ink-2">
          {count === 1 ? '1 calculator' : `${count} calculators`}
        </p>
        {filtered ? (
          <button
            type="button"
            className="min-h-11 rounded-md px-2 text-[0.9rem] font-semibold text-blue underline underline-offset-4"
            onClick={reset}
          >
            Show all
          </button>
        ) : null}
      </div>
      {count ? null : (
        <div className="calc-panel mt-2 p-6 text-center">
          <p className="text-[1rem] font-semibold text-ink">No calculator matches that.</p>
          <p className="mt-1 text-[0.95rem] text-ink-2">
            Try a shorter word, or look at all of them.
          </p>
          <button type="button" className={`${quiet} mt-4`} onClick={reset}>
            Clear the search
          </button>
        </div>
      )}
      {shown.map((g) => (
        <section key={g.title} className="mt-6">
          <h2 className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">{g.title}</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/en/${c.slug}`}
                  className="flex h-full items-center gap-4 rounded-[18px] border border-line bg-surface p-4 transition-colors hover:bg-chip"
                >
                  {c.art}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[1.05rem] leading-tight font-semibold text-ink">
                      {c.name}
                    </span>
                    <span className="mt-1 block text-[0.88rem] leading-snug text-ink-2">
                      {c.intro}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
