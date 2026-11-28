'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

import type { Dictionary } from '@/i18n/dictionaries';
import { Kicker, SectionTitle } from './ui';

const ORDER = [1, 4, 2, 3, 5, 6];
const src = (i: number) => `/shots/app-0${ORDER[i]}.webp`;

/**
 * Scroll-driven product tour. All six steps and screenshots are in the server
 * HTML; on desktop a sticky phone swaps to the step in view, on mobile every
 * step carries its own screenshot. JS only chooses which one is highlighted.
 */
export function Showcase({ t }: { t: Dictionary['showcase'] }) {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
        }
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <section
      id="showcase"
      aria-labelledby="showcase-title"
      className="on-dark scroll-mt-20 bg-bg py-20 text-ink lg:py-28"
    >
      <div className="mx-auto w-full max-w-[73rem] px-5 sm:px-8">
        <div className="max-w-[42rem]">
          <Kicker>{t.eyebrow}</Kicker>
          <SectionTitle id="showcase-title" className="mt-3">
            {t.title}
          </SectionTitle>
          <p className="mt-5 text-[1.05rem] leading-relaxed text-ink-2">{t.lead}</p>
        </div>

        <div className="mt-14 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-20">
          <ol className="space-y-12 lg:space-y-0">
            {t.items.map((item, i) => (
              <li
                key={item.title}
                data-i={i}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                className="lg:flex lg:min-h-[70vh] lg:items-center"
              >
                <div
                  className={`transition-opacity duration-500 lg:opacity-35 ${active === i ? 'lg:opacity-100' : ''}`}
                >
                  <span className="font-mono text-[0.8rem] text-accent">0{i + 1}</span>
                  <h3 className="mt-2 text-balance text-[1.7rem] leading-tight font-medium tracking-[-0.02em] sm:text-[2.2rem]">
                    {item.title}
                  </h3>
                  <p className="mt-3 max-w-[30rem] text-[1.02rem] leading-relaxed text-ink-2">
                    {item.body}
                  </p>
                </div>
                <div className="mx-auto mt-6 w-[15.5rem] lg:hidden">
                  <Image
                    src={src(i)}
                    alt={item.alt}
                    width={600}
                    height={1200}
                    sizes="250px"
                    className="h-auto w-full rounded-[1.4rem] shadow-[var(--w-shadow-lg)]"
                  />
                </div>
              </li>
            ))}
          </ol>

          <div className="relative hidden lg:block">
            <div
              style={{ width: 'min(20rem, calc((100vh - 8rem) / 2))' }}
              className="sticky top-24 mx-auto aspect-[1/2]"
            >
              {t.items.map((item, i) => (
                <Image
                  key={item.title}
                  src={src(i)}
                  alt={active === i ? item.alt : ''}
                  aria-hidden={active === i ? undefined : true}
                  width={600}
                  height={1200}
                  sizes="320px"
                  className={`absolute inset-0 h-full w-full rounded-[1.8rem] object-contain shadow-[var(--w-shadow-lg)] transition-[opacity,transform] duration-500 ease-[var(--ease-out)] ${
                    active === i ? 'scale-100 opacity-100' : 'scale-[0.97] opacity-0'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
