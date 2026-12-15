import type { Dictionary } from '@/i18n/dictionaries';
import { site } from '@/lib/site';
import { AttributedLink } from './attributed-link';

/** A slim light strip: where to get Waves (stores, web, watch, assistants). */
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
    { name: t.getOn.wear, href: site.androidUrl, kind: 'store', external: true },
    { name: t.getOn.ai, href: `/${locale}/mcp`, kind: 'web', external: false },
  ] as const;
  const chip =
    'inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white/60 px-4 text-[0.95rem] font-semibold';

  return (
    <section aria-label={t.getOn.label} className="on-light">
      <div className="border-y border-line py-8">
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
