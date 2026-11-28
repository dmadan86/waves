import type { Dictionary } from '@/i18n/dictionaries';
import { CountUp } from './count-up';
import { Kicker, SectionTitle } from './ui';

/** Light band under the hero: what Waves is made for, four facts, and the markets it launches in. */
export function ProofBand({ t }: { t: Dictionary['proof'] }) {
  const track = (hidden: boolean) => (
    <ul
      className="flex shrink-0 items-center gap-10 pe-10"
      aria-hidden={hidden || undefined}
      {...(hidden ? { inert: true } : {})}
    >
      {t.markets.map((m) => (
        <li key={m} className="font-display text-[1.6rem] text-ink-2 sm:text-[2rem]">
          {m}
          <span className="ms-10 text-accent" aria-hidden="true">
            ●
          </span>
        </li>
      ))}
    </ul>
  );

  return (
    <section aria-labelledby="proof-title" className="on-light py-20 lg:py-28">
      <div className="mx-auto w-full max-w-[73rem] px-5 sm:px-8">
        <Kicker>{t.eyebrow}</Kicker>
        <SectionTitle id="proof-title" className="mt-3 max-w-[40rem]">
          {t.title}
        </SectionTitle>
        <p className="mt-5 max-w-[38rem] text-[1.05rem] leading-relaxed text-ink-2">{t.lead}</p>

        <dl className="mt-12 grid gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {t.stats.map((s, i) => (
            <div
              key={s.label}
              className={`reveal-on-scroll border-line ps-0 sm:ps-6 ${i > 0 ? 'lg:border-s' : ''} ${i % 2 ? 'sm:border-s lg:border-s' : ''}`}
            >
              <dd className="font-display text-[3.6rem] leading-none font-light tracking-[-0.03em] text-accent sm:text-[4.4rem]">
                <CountUp value={s.value} suffix={s.suffix} />
              </dd>
              <dt className="mt-3 text-[1.05rem] font-semibold text-ink">{s.label}</dt>
              <dd className="mt-1 max-w-[16rem] text-[0.92rem] leading-snug text-ink-2">
                {s.body}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-16 border-y border-line py-6">
        <p className="mb-4 text-center text-[0.72rem] font-semibold tracking-[0.12em] text-ink-3 uppercase rtl:tracking-normal">
          {t.marketsLabel}
        </p>
        <div className="marquee overflow-hidden" dir="ltr">
          <div className="marquee-track flex w-max">
            {track(false)}
            {track(true)}
          </div>
        </div>
      </div>
    </section>
  );
}
