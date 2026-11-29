'use client';

import { useEffect, useState, type ReactNode } from 'react';

import type { Dictionary } from '@/i18n/dictionaries';
import { ArrowRight, Check, Mic } from './icons';
import { Button, Kicker } from './ui';

type How = Dictionary['how'];

const chip = 'rounded-full border border-line bg-chip px-2.5 py-1 text-[0.8rem] font-medium text-ink';

function Add({ m }: { m: How['mock'] }) {
  return (
    <>
      <div className="rounded-xl border border-line bg-paper p-3">
        <p className="text-[0.95rem] font-semibold text-ink">{m.dinner}</p>
        <p className="mt-0.5 text-[1.5rem] font-bold leading-tight text-ink">{m.total}</p>
        <p className="text-[0.8rem] text-ink-2">{m.paidBy}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <span className={chip}>{m.type}</span>
        <span className={chip}>{m.scan}</span>
        <span className={`${chip} inline-flex items-center gap-1`}>
          <Mic className="h-3.5 w-3.5 text-accent" />
          {m.say}
        </span>
      </div>
    </>
  );
}

function Split({ m }: { m: How['mock'] }) {
  const people = [m.you, m.sam, m.priya];
  return (
    <>
      <ul className="grid grid-cols-3 gap-2">
        {people.map((p) => (
          <li key={p} className="rounded-xl border border-line bg-paper p-2 text-center">
            <span className="mx-auto grid h-9 w-9 place-items-center rounded-full bg-accent-wash text-[0.95rem] font-bold text-accent">
              {p.charAt(0)}
            </span>
            <p className="mt-1 truncate text-[0.8rem] text-ink-2">{p}</p>
            <p className="text-[0.95rem] font-semibold text-ink">{m.each}</p>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-3 rounded-full bg-chip p-1 text-center text-[0.8rem] font-medium">
        <span className="rounded-full bg-accent px-2 py-1 text-white">{m.equally}</span>
        <span className="px-2 py-1 text-ink-2">{m.exact}</span>
        <span className="px-2 py-1 text-ink-2">{m.percent}</span>
      </div>
    </>
  );
}

function Settle({ m, done }: { m: How['mock']; done: boolean }) {
  return (
    <>
      <div className="rounded-xl border border-line bg-paper p-3">
        <p className="text-[0.95rem] font-semibold text-ink">{m.samPays}</p>
        <span className="mt-2 inline-block rounded-full bg-accent px-3.5 py-1.5 text-[0.85rem] font-semibold text-white">
          {m.openPay}
        </span>
      </div>
      {/* Reserve the row so the card does not jump when the pill appears. */}
      <p
        className={`mt-3 inline-flex items-center gap-1.5 rounded-full bg-up/12 px-3 py-1 text-[0.85rem] font-semibold text-up transition-opacity duration-300 motion-reduce:transition-none ${done ? 'opacity-100' : 'opacity-0'}`}
      >
        <Check className="h-4 w-4" />
        {m.settled}
      </p>
    </>
  );
}

export function Steps({ t, appUrl }: { t: How; appUrl: string }) {
  // null = nothing highlighted (reduced motion: every step shown equally).
  const [active, setActive] = useState<number | null>(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (reduced || paused) return;
    const id = setInterval(() => setActive((a) => ((a ?? -1) + 1) % 3), 2500);
    return () => clearInterval(id);
  }, [reduced, paused]);

  const screens: ReactNode[] = [
    <Add key="a" m={t.mock} />,
    <Split key="s" m={t.mock} />,
    <Settle key="t" m={t.mock} done={reduced || active === 2} />,
  ];

  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-20 py-12 lg:py-16">
      <div className="mx-auto w-full max-w-[73rem] px-5 sm:px-8">
        <div className="max-w-2xl">
          <Kicker>{t.eyebrow}</Kicker>
          <h2
            id="how-title"
            className="mt-3 text-balance text-[2.1rem] font-bold leading-[1.08] tracking-[-0.02em] text-ink sm:text-[3.2rem]"
          >
            {t.title}
          </h2>
          <p className="mt-4 text-[1.05rem] leading-relaxed text-ink-2 sm:text-[1.2rem]">
            {t.subtitle}
          </p>
        </div>

        <ol
          className="mt-8 grid gap-4 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-stretch md:gap-3"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          {t.steps.map((step, i) => {
            const on = reduced || active === i;
            return (
              <li key={step.title} className="contents">
                <div
                  tabIndex={0}
                  onFocus={() => setActive(i)}
                  onMouseEnter={() => setActive(i)}
                  className={`min-w-0 rounded-[1.4rem] bg-surface p-5 shadow-[var(--w-shadow-card)] outline-none transition-[box-shadow,transform] duration-300 focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none ${
                    on && !reduced ? 'ring-2 ring-accent md:-translate-y-1' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-[0.95rem] font-bold text-white">
                      {i + 1}
                    </span>
                    <h3 className="text-[1.15rem] font-bold text-ink">{step.title}</h3>
                  </div>
                  <p className="mt-2 text-[0.92rem] leading-snug text-ink-2">{step.body}</p>
                  <div
                    aria-hidden="true"
                    className="mt-4 rounded-2xl bg-bg p-3 ring-1 ring-line"
                  >
                    {screens[i]}
                  </div>
                </div>
                {i < t.steps.length - 1 ? (
                  <ArrowRight
                    aria-hidden="true"
                    className="hidden h-5 w-5 self-center text-ink-3 md:block rtl:-scale-x-100"
                  />
                ) : null}
              </li>
            );
          })}
        </ol>

        <Button href={appUrl} external size="lg" arrow={false} className="mt-8">
          {t.cta}
        </Button>
      </div>
    </section>
  );
}
