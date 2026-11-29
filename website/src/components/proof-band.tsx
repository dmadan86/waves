import type { Dictionary } from '@/i18n/dictionaries';
import { site } from '@/lib/site';
import { AttributedLink } from './attributed-link';
import { CountUp } from './count-up';
import { Kicker, SectionTitle } from './ui';

/** Light band under the hero: what Waves is made for, four facts, and where to get it. */
export function ProofBand({
  t,
  stores,
  locale,
}: {
  t: Dictionary['proof'];
  stores: Dictionary['stores'];
  locale: string;
}) {
  const places = [
    { name: stores.appStore, href: site.iosUrl, kind: 'store', external: true },
    { name: stores.googlePlay, href: site.androidUrl, kind: 'store', external: true },
    { name: t.getOn.web, href: site.appUrl, kind: 'web', external: true },
    { name: t.getOn.watch, href: site.iosUrl, kind: 'store', external: true },
    { name: t.getOn.wear, href: '', kind: 'store', external: false },
    { name: t.getOn.ai, href: `/${locale}/mcp`, kind: 'web', external: false },
  ] as const;
  const chip =
    'inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white/60 px-4 text-[0.95rem] font-semibold';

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

      <div className="mt-16 border-y border-line py-8">
        <div className="mx-auto w-full max-w-[73rem] px-5 sm:px-8">
          <p className="mb-4 text-[0.72rem] font-semibold tracking-[0.12em] text-ink-3 uppercase rtl:tracking-normal">
            {t.getOn.label}
          </p>
          <ul className="flex flex-wrap gap-2.5">
            {places.map((c) => (
              <li key={c.name}>
                {c.href ? (
                  <AttributedLink
                    href={c.href}
                    kind={c.kind}
                    placement="proof-get-on"
                    {...(c.external ? { rel: 'noreferrer', target: '_blank' } : {})}
                    className={`${chip} text-ink transition-colors hover:border-accent hover:text-accent`}
                  >
                    {c.name}
                  </AttributedLink>
                ) : (
                  <span className={`${chip} text-ink-3`}>
                    {c.name}
                    <span className="text-[0.75rem] font-normal">({t.getOn.soon})</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
