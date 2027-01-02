'use client';

import { Fragment, useState } from 'react';

import type { AppCol, TRow, Verdict } from '@/content/comparison-table';
import { Check, Chevron, Close, Search } from './icons';
import { WaveMark } from './logo';

const words: Record<Verdict, string> = {
  Yes: 'Included',
  Partly: 'Limited',
  No: 'Unavailable',
  Unclear: 'Unclear',
};

/** Plain letter tiles: the other apps' logos are their trademarks. */
const tile: Record<string, string> = {
  splitwise: 'bg-[#0f766e]',
  tricount: 'bg-[#4338ca]',
  'settle-up': 'bg-[#c2410c]',
  splid: 'bg-[#0e7490]',
  kittysplit: 'bg-[#a16207]',
  cashinator: 'bg-[#1e293b]',
};

function Mark({ v, label = true }: { v: Verdict; label?: boolean }) {
  const a11y = label ? { role: 'img', 'aria-label': words[v] } : { 'aria-hidden': true };
  return (
    <span {...a11y} className="inline-flex h-6 w-6 items-center justify-center align-middle">
      {v === 'Yes' ? (
        <Check className="h-6 w-6 stroke-[2.6] text-[#15803d]" />
      ) : v === 'No' ? (
        <Close className="h-6 w-6 stroke-[2.6] text-[#dc2626]" />
      ) : v === 'Partly' ? (
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#d97706]">
          <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
          <path d="M12 2.5a9.5 9.5 0 0 0 0 19Z" fill="currentColor" />
        </svg>
      ) : (
        <span className="text-[1.2rem] font-semibold text-ink-3">?</span>
      )}
    </span>
  );
}

export function ComparisonTable({ apps, rows }: { apps: AppCol[]; rows: TRow[] }) {
  const [query, setQuery] = useState('');
  const [hidden, setHidden] = useState<string[]>([]);
  const [diffOnly, setDiffOnly] = useState(false);
  const [open, setOpen] = useState<string[]>([]);

  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const shown = apps.filter((a) => !hidden.includes(a.id));
  const needle = query.trim().toLowerCase();
  const list = rows.filter(
    (r) =>
      `${r.label} ${r.keywords ?? ''}`.toLowerCase().includes(needle) &&
      (!diffOnly || new Set(shown.map((a) => r.cells[a.id].v)).size > 1),
  );

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <label className="flex min-h-12 w-full items-center gap-3 rounded-md border border-line-strong bg-surface px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue sm:w-96">
          <Search className="h-5 w-5 shrink-0 text-ink-3" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a feature"
            aria-label="Find a feature"
            className="w-full bg-transparent text-base text-ink outline-none placeholder:text-ink-3"
          />
        </label>
        <details className="group relative">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-md border border-line-strong bg-surface px-4 text-base text-ink [&::-webkit-details-marker]:hidden">
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="h-5 w-5 fill-none stroke-current stroke-[1.8]"
            >
              <path d="M3 8h9M18 8h3M3 16h3M12 16h9" />
              <circle cx="15" cy="8" r="2.5" />
              <circle cx="9" cy="16" r="2.5" />
            </svg>
            Filter apps
            {hidden.length ? <span className="text-ink-3">({shown.length})</span> : null}
          </summary>
          <fieldset className="absolute start-0 z-30 mt-2 w-56 rounded-md border border-line bg-surface p-2 shadow-lg">
            <legend className="sr-only">Apps to show</legend>
            {apps.slice(1).map((a) => (
              <label
                key={a.id}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-3 text-ink hover:bg-chip"
              >
                <input
                  type="checkbox"
                  checked={!hidden.includes(a.id)}
                  onChange={() => setHidden((h) => toggle(h, a.id))}
                  className="h-4 w-4 accent-[#1d5ddd]"
                />
                {a.name}
              </label>
            ))}
          </fieldset>
        </details>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base text-ink sm:ms-auto">
          <input
            type="checkbox"
            role="switch"
            checked={diffOnly}
            onChange={(e) => setDiffOnly(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="relative h-7 w-12 rounded-full bg-line-strong transition-colors after:absolute after:start-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[#1d5ddd] peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue"
          />
          Differences only
        </label>
      </div>

      <div className="@container mt-6 overflow-x-auto rounded-lg border border-line-strong">
        <table className="w-full border-collapse bg-surface">
          <caption className="sr-only">
            Features of {shown.map((a) => a.name).join(', ')}. Open a feature for details and
            sources.
          </caption>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky start-0 z-10 w-[9.5rem] min-w-[9.5rem] border-e border-line bg-surface px-3 py-4 text-start text-[1.05rem] font-semibold text-ink sm:w-64 sm:min-w-64 sm:px-5"
              >
                Feature
              </th>
              {shown.map((a) => (
                <th
                  key={a.id}
                  scope="col"
                  className={`min-w-[6.25rem] border-e border-line px-2 py-3 text-center text-[0.95rem] font-semibold text-ink last:border-e-0 ${a.id === 'waves' ? 'bg-accent-wash' : ''}`}
                >
                  {a.id === 'waves' ? (
                    <WaveMark className="mx-auto mb-1.5 h-10 w-10" />
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`mx-auto mb-1.5 flex h-10 w-10 items-center justify-center rounded-md text-lg font-bold text-white ${tile[a.id]}`}
                    >
                      {a.name[0]}
                    </span>
                  )}
                  {a.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((r) => {
              const isOpen = open.includes(r.id);
              return (
                <Fragment key={r.id}>
                  {/* The button's own click bubbles here, so the whole row opens by mouse or keyboard. */}
                  <tr
                    onClick={() => setOpen((o) => toggle(o, r.id))}
                    className="group/row cursor-pointer border-t border-line"
                  >
                    <th
                      scope="row"
                      className="sticky start-0 z-10 border-e border-line bg-surface text-start font-semibold text-ink group-hover/row:bg-chip"
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={`more-${r.id}`}
                        className="flex min-h-14 w-full cursor-pointer items-center gap-2 px-3 text-start text-[0.9rem] sm:px-5 sm:text-base"
                      >
                        {r.label}
                        <Chevron
                          className={`h-4 w-4 shrink-0 text-ink-3 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </th>
                    {shown.map((a) => (
                      <td
                        key={a.id}
                        className={`border-e border-line px-2 text-center last:border-e-0 ${a.id === 'waves' ? 'bg-accent-wash' : 'group-hover/row:bg-chip'}`}
                      >
                        <Mark v={r.cells[a.id].v} />
                      </td>
                    ))}
                  </tr>
                  {/* Closed rows stay in the page, so the details are there without JavaScript tricks. */}
                  <tr id={`more-${r.id}`} hidden={!isOpen} className="border-t border-line bg-bg">
                    <td colSpan={shown.length + 1} className="p-0">
                      <ul className="sticky start-0 grid w-[100cqw] gap-x-8 gap-y-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
                        {shown.map((a) => {
                          const cell = r.cells[a.id];
                          return (
                            <li key={a.id} className="text-[0.9rem] leading-[1.55] text-ink-2">
                              <span className="flex items-center gap-1.5 font-semibold text-ink">
                                <Mark v={cell.v} label={false} />
                                {a.name}: {words[cell.v]}
                              </span>
                              {cell.n}
                              {cell.s?.map((i) => (
                                <a
                                  key={i}
                                  href={`#src-${a.id}-${i + 1}`}
                                  className="ms-1 whitespace-nowrap text-blue underline"
                                  aria-label={`Source ${i + 1} for ${a.name}`}
                                >
                                  [{i + 1}]
                                </a>
                              ))}
                            </li>
                          );
                        })}
                      </ul>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {list.length ? null : (
          <p className="sticky start-0 w-[100cqw] border-t border-line p-6 text-center text-ink-2">
            No feature matches. Clear the search or turn off Differences only.
          </p>
        )}
      </div>

      <ul className="mt-5 flex flex-wrap gap-x-8 gap-y-2 text-[0.95rem] text-ink-2">
        {(Object.keys(words) as Verdict[]).map((v) => (
          <li key={v} className="flex items-center gap-2">
            <Mark v={v} label={false} /> {words[v]}
          </li>
        ))}
      </ul>
    </>
  );
}
