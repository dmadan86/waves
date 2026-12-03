import Image from 'next/image';

import type { Dictionary } from '@/i18n/dictionaries';
import { Kicker, SectionTitle } from './ui';

// Dictionary items in order: owed, nudge, scan.
const SHOTS = ['/shots/app-01.webp', '/shots/app-04.webp', '/shots/app-03.webp'];

/**
 * Three app screens in a row. The store-card images carry a slogan in their top
 * quarter; the 2:3 frame with object-bottom crops it so only the phone shows.
 */
export function Showcase({ t }: { t: Dictionary['showcase'] }) {
  return (
    <section
      id="showcase"
      aria-labelledby="showcase-title"
      className="on-dark scroll-mt-20 bg-bg py-14 text-ink lg:py-20"
    >
      <div className="mx-auto w-full max-w-[73rem] px-5 sm:px-8">
        <div className="max-w-[42rem]">
          <Kicker>{t.eyebrow}</Kicker>
          <SectionTitle id="showcase-title" className="mt-3">
            {t.title}
          </SectionTitle>
          <p className="mt-4 text-[1.05rem] leading-relaxed text-ink-2">{t.lead}</p>
        </div>

        <ol className="mt-10 grid gap-8 sm:grid-cols-3 sm:gap-6">
          {t.items.map((item, i) => (
            <li key={item.title}>
              <div className="mx-auto aspect-[2/3] w-full max-w-[17rem] overflow-hidden rounded-[1.6rem] shadow-[var(--w-shadow-lg)]">
                <Image
                  src={SHOTS[i]}
                  alt={item.alt}
                  width={600}
                  height={1200}
                  sizes="(min-width: 640px) 272px, 80vw"
                  className="h-full w-full object-cover object-bottom"
                />
              </div>
              <h3 className="mt-5 text-[1.25rem] leading-tight font-medium tracking-[-0.01em]">
                {item.title}
              </h3>
              <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-2">{item.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
