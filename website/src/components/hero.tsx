import Link from 'next/link';

import type { Dictionary } from '@/i18n/dictionaries';
import { ArrowRight, Check } from './icons';
import { HeroStage } from './hero-demo';
import { site } from '@/lib/site';
import { StoreBadges } from './store-badges';

/** The home hero: centred copy over a background film, with a phone demo that follows the film below. */
export function Hero({
  t,
  stores,
  locale,
  announce,
}: {
  t: Dictionary['hero'];
  stores: Dictionary['stores'];
  locale: string;
  announce: Dictionary['announce'];
}) {
  return (
    <HeroStage t={t.demo}>
      <div className="relative mx-auto flex w-full max-w-[60rem] flex-col items-center px-5 pt-28 text-center [text-shadow:0_1px_16px_rgb(6_20_43_/_0.7)] sm:px-8 lg:pt-36">
        <a
          href={announce.href}
          className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/20 bg-white/10 py-1.5 ps-4 pe-3 text-[0.82rem] text-[#E6F0FC] backdrop-blur transition-colors hover:bg-white/20"
        >
          <span className="truncate">{announce.text}</span>
          <span className="inline-flex shrink-0 items-center gap-1 font-medium text-white">
            {announce.cta}
            <ArrowRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
          </span>
        </a>
        <h1 className="mt-6 font-display text-[2.5rem] leading-[1.06] font-extralight tracking-[-0.03em] text-balance sm:text-[3.8rem] lg:text-[4.5rem] rtl:leading-[1.25] rtl:tracking-normal">
          <span className="block">{t.titleStart}</span>{' '}
          <span className="block font-light text-[#A8D0F8]">{t.titleAccent}</span>
        </h1>
        <p className="mt-5 max-w-[39rem] text-[1.08rem] leading-[1.55] text-[#E6F0FC]">
          {t.subtitle}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
          <StoreBadges t={stores} className="justify-center" />
          <a
            href={site.appUrl}
            className="inline-flex h-11 min-w-[8.75rem] items-center justify-center gap-2 rounded-lg border border-white/30 bg-white/10 px-3.5 text-[1.02rem] font-semibold text-white backdrop-blur transition-transform hover:-translate-y-0.5 hover:bg-white/20"
          >
            {t.openWeb}
            <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
          </a>
        </div>
        <Link
          href={`/${locale}/companies`}
          className="mt-5 inline-flex items-center gap-1.5 text-[0.92rem] font-medium text-[#CFE4FB] hover:underline"
        >
          {t.ctaBusiness}
          <ArrowRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
        </Link>
        <ul className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-1.5 text-[0.82rem] text-[#E6F0FC]">
          {t.trust.map((item) => (
            <li key={item} className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-[#6EE7B7]" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </HeroStage>
  );
}
