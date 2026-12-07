'use client';

import { useState } from 'react';

import type { Dictionary } from '@/i18n/dictionaries';
import { ArrowRight, Chevron, Search } from './icons';
import { Kicker, SectionTitle } from './ui';

const INITIAL = 8;

/**
 * Native `<details>` rows: they open with JavaScript off, are already
 * keyboard-operable and announced correctly. Script only narrows the list:
 * a topic pill, a search box and the "view all" toggle. The first eight
 * questions in the dictionary are the ones shown before anyone filters, so
 * their order there is the order of importance.
 */
export function Faq({ t }: { t: Dictionary['faq'] }) {
  const [cat, setCat] = useState('all');
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);

  const q = query.trim().toLowerCase();
  const matches = t.items.filter(
    (item) =>
      (cat === 'all' || item.c === cat) && (!q || `${item.q} ${item.a}`.toLowerCase().includes(q)),
  );
  const browsing = cat === 'all' && !q;
  const shown = browsing && !all ? matches.slice(0, INITIAL) : matches;
  const half = Math.ceil(shown.length / 2);
  const columns = [shown.slice(0, half), shown.slice(half)].filter((c) => c.length > 0);

  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 py-10 lg:py-12">
      <div className="mx-auto w-full max-w-[73rem] px-5 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Kicker>{t.eyebrow}</Kicker>
            <SectionTitle id="faq-title" className="mt-2">
              {t.title}
            </SectionTitle>
          </div>
          <label className="flex h-11 w-full items-center gap-2.5 rounded-full bg-surface px-4 shadow-[var(--w-shadow-card)] focus-within:ring-2 focus-within:ring-accent sm:w-72">
            <Search className="h-4 w-4 shrink-0 text-ink-3" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCat('all'); // a search looks through every topic
              }}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="w-full min-w-0 bg-transparent text-[0.9rem] text-ink outline-none placeholder:text-ink-3"
            />
          </label>
        </div>

        <div
          role="group"
          aria-label={t.categoriesLabel}
          className="-mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pt-1 pb-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-1"
        >
          {Object.entries(t.categories).map(([id, label]) => {
            const active = cat === id;
            const count =
              id === 'all' ? t.items.length : t.items.filter((item) => item.c === id).length;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setCat(id);
                  setQuery('');
                }}
                className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-[0.84rem] font-semibold transition-colors ${
                  active
                    ? 'bg-accent text-accent-ink'
                    : 'bg-surface text-ink-2 shadow-[var(--w-shadow-card)] hover:text-ink'
                }`}
              >
                {label}
                <span className={`text-[0.72rem] ${active ? 'opacity-90' : 'text-ink-3'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div aria-live="polite" className="mt-1 grid items-start gap-3 sm:mt-4 md:grid-cols-2">
          {columns.map((column, c) => (
            <div
              key={c}
              className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-[var(--w-shadow-card)]"
            >
              {column.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 text-start text-[0.93rem] font-medium text-ink group-open:text-accent [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent-wash text-accent transition-colors group-open:bg-accent group-open:text-accent-ink">
                      <Chevron className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                    </span>
                  </summary>
                  <p className="px-5 pb-4 text-[0.88rem] leading-[1.6] break-words text-ink-2">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          ))}
          {shown.length === 0 && (
            <p className="rounded-2xl bg-surface px-5 py-4 text-[0.9rem] text-ink-2 shadow-[var(--w-shadow-card)] md:col-span-2">
              {t.noResults}
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl bg-accent-wash px-5 py-3.5">
          <p className="text-[0.88rem] text-ink-2">
            {t.helpBefore}{' '}
            <a
              href={`mailto:${t.helpEmail}`}
              dir="ltr"
              className="font-semibold text-accent hover:underline"
            >
              {t.helpEmail}
            </a>
          </p>
          {browsing && (
            <button
              type="button"
              onClick={() => setAll((v) => !v)}
              aria-expanded={all}
              className="inline-flex items-center gap-1.5 text-[0.88rem] font-semibold text-accent hover:underline"
            >
              {all ? t.viewLess : `${t.viewAll} (${t.items.length})`}
              <ArrowRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
