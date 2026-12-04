'use client';

import { useId, useRef, useState } from 'react';

import type { Guide } from '@/lib/mcp-guide';

import { CopyCode } from './copy-code';

/** Per-assistant tabs, each with numbered steps and copy buttons. Panels stay in the DOM. */
export function McpGuide({ guides, endpoint }: { guides: Guide[]; endpoint: string }) {
  const [active, setActive] = useState(0);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const copyProps = { copyLabel: 'Copy', copy: 'Copy', copied: 'Copied' };

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = guides.length;
    const to =
      e.key === 'ArrowRight'
        ? (i + 1) % n
        : e.key === 'ArrowLeft'
          ? (i + n - 1) % n
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? n - 1
              : null;
    if (to === null) return;
    e.preventDefault();
    setActive(to);
    refs.current[to]?.focus();
  };

  return (
    <div lang="en">
      <div role="tablist" aria-label="Choose your assistant" className="flex flex-wrap gap-2">
        {guides.map((g, i) => (
          <button
            key={g.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            id={`${base}-t-${g.id}`}
            aria-selected={active === i}
            aria-controls={`${base}-p-${g.id}`}
            tabIndex={active === i ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKey(e, i)}
            className={`inline-flex h-10 items-center rounded-full px-4 text-[0.86rem] font-semibold whitespace-nowrap transition-colors ${
              active === i
                ? 'bg-accent text-accent-ink shadow-[0_6px_16px_rgb(10_102_194_/_0.28)]'
                : 'bg-chip text-ink-2 hover:text-ink'
            }`}
          >
            {g.name}
          </button>
        ))}
      </div>
      {guides.map((g, i) => (
        <div
          key={g.id}
          role="tabpanel"
          id={`${base}-p-${g.id}`}
          aria-labelledby={`${base}-t-${g.id}`}
          hidden={active !== i}
          className="mt-5 grid gap-6 lg:grid-cols-[1fr_22rem] lg:gap-8"
        >
          <div className="min-w-0">
            <p className="text-[0.82rem] leading-[1.5] text-ink-3">{g.where}</p>
            <ol className="mt-3 space-y-3">
              {g.steps.map((s, n) => (
                <li key={s} className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-wash text-[0.75rem] font-bold text-accent">
                    {n + 1}
                  </span>
                  <span className="text-[0.92rem] leading-[1.55] text-ink-2">{s}</span>
                </li>
              ))}
            </ol>
            {g.after ? (
              <p className="mt-4 text-[0.82rem] leading-[1.55] text-ink-2">{g.after}</p>
            ) : null}
          </div>
          <div className="min-w-0 space-y-3 self-start rounded-2xl bg-chip/70 p-3.5">
            <CopyCode code={endpoint} label="Server address" inline compact {...copyProps} />
            {g.snippet ? (
              <CopyCode code={g.snippet} label={g.snippetLabel} compact {...copyProps} />
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
