import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AttributedLink } from '@/components/attributed-link';
import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { ArrowRight } from '@/components/icons';
import { FaqSection, infoCard, infoH2, infoPageJsonLd } from '@/components/info-page';
import { StoreBadges } from '@/components/store-badges';
import { compareSlug, disclaimerFor } from '@/content/competitors';
import {
  appName,
  DASH,
  featureRows,
  pickByTrip,
  TRAVEL_CHECKED,
  travelApps,
  travelSlugs,
  wavesTravel,
} from '@/content/travel-apps';
import { byRowSlug } from '@/content/best-apps';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { site } from '@/lib/site';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const path = '/best-travel-expense-apps';
const title = 'Best apps to split travel expenses in 2026: group trips compared';
const description =
  'Tricount, Splid, Settle Up, Splitwise, TravelSpend and Waves compared for group trips: offline, currencies, splitting and ads, with who each suits.';

export const metadata: Metadata = socialMetadata({ title, description, path });

const faq = [
  {
    q: 'What is the best free app to split trip expenses?',
    a: 'For most trips, Tricount: it is free with no ads or daily expense cap, and you can try it without signing up. Splid needs no sign-up either. Waves is free too, with no limit on people or expenses, but it shows ads on Free and needs a free account to join.',
  },
  {
    q: 'Which travel expense apps work offline?',
    a: 'Tricount, Splid, Splitwise, TravelSpend and Waves all say they work offline, and Settle Up’s App Store listing says the same. Expenses added without signal are stored on the phone and sync when you are back online. Check that everyone has the app before you leave.',
  },
  {
    q: 'Which app is best for trips in several currencies?',
    a: 'Splid and TravelSpend convert amounts for you automatically, and Splid lists 150+ currencies. Waves supports every currency, free, but you set the rate you actually got per bill, person or trip; it does not fetch live rates. Splitwise lists 100+ currencies, with conversion on Pro.',
  },
  {
    q: 'Can two families split a trip by family?',
    a: 'In Waves, yes: inside a group you can put people who pay together into a family, then split a bill by family instead of by person. The other apps here do not list this on their official pages, so there you would split per person and settle between families by hand.',
  },
];

const wrapCell = 'px-3 py-3 text-ink-2';

function Table({ heads, rows, min }: { heads: string[]; rows: string[][]; min: string }) {
  return (
    <div className="mt-3 overflow-x-auto rounded-xl shadow-[var(--w-shadow-sm)]">
      <table className={`w-full ${min} border-collapse bg-surface text-left text-[0.8rem]`}>
        <thead>
          <tr className="border-b border-line text-ink">
            {heads.map((h) => (
              <th key={h} scope="col" className="px-3 py-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-b border-line align-top last:border-0">
              <th scope="row" className="px-3 py-3 font-medium text-ink">
                {r[0]}
              </th>
              {r.slice(1).map((c, i) => (
                <td key={i} className={wrapCell}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const li = 'text-[0.9rem] leading-[1.6] text-ink-2';

function Bullets({ heading, items }: { heading: string; items: string[] }) {
  return (
    <div>
      <h4 className="text-[0.85rem] font-semibold text-ink">{heading}</h4>
      <ul className="mt-1 list-disc space-y-1 ps-5">
        {items.map((p) => (
          <li key={p} className={li}>
            {p}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function BestTravelAppsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');
  const names = [...travelSlugs.map(appName), 'Waves'];

  const jsonLd = infoPageJsonLd({ name: 'Best travel expense apps', path }, faq, [
    {
      '@type': 'ItemList',
      name: title,
      itemListElement: names.map((name, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name,
        url: comparePageUrl(
          name === 'Waves' ? '/compare' : `/compare/${compareSlug(byRowSlug(travelSlugs[i]))}`,
        ),
      })),
    },
  ]);
  const sections = [
    ...travelSlugs.map((s) => ({
      id: s,
      name: appName(s),
      suits: travelApps[s].suits,
      pros: travelApps[s].pros,
      cons: [travelApps[s].short],
      link: travelApps[s].link,
      compare: `/en/compare/${compareSlug(byRowSlug(s))}`,
    })),
    {
      id: 'waves',
      name: 'Waves',
      suits: 'offline use, every currency, families as one unit and voice entry',
      pros: wavesTravel.pros,
      cons: wavesTravel.cons,
      link: { label: 'Waves pricing', url: `/en/pricing` },
      compare: '',
    },
  ];

  return (
    <CompareShell t={t} jsonLd={jsonLd} current>
      <article className="mx-auto max-w-4xl pt-4">
        <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-3">
          <Link href="/en" className="hover:text-ink">
            Waves
          </Link>{' '}
          <span aria-hidden="true">/</span>{' '}
          <span aria-current="page">Best travel expense apps</span>
        </nav>
        <h1 className="display mt-6 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">{title}</h1>
        <p className="mt-4 text-base leading-relaxed text-ink-2">
          <strong className="text-ink">Short answer:</strong> Tricount is the simplest free pick for
          most trips. Splid suits a no-sign-up tally in many currencies, Settle Up a group that
          wants fewer payments, and Splitwise a crowd that already has it. TravelSpend is for
          keeping to a budget. Waves suits offline use, every currency, families as one unit and
          voice entry.
        </p>
        <p className="mt-2 text-base font-medium text-ink">
          We make Waves. Every other app’s facts come from its own site or store page, checked{' '}
          {TRAVEL_CHECKED}.
        </p>

        <section className="mt-10" aria-labelledby="pick-h">
          <h2 id="pick-h" className={infoH2}>
            Pick by trip
          </h2>
          <Table heads={['Trip', 'Pick and why']} rows={pickByTrip} min="min-w-[36rem]" />
        </section>

        <section className="mt-10" aria-labelledby="table-h">
          <h2 id="table-h" className={infoH2}>
            Feature comparison
          </h2>
          <Table
            heads={['Feature', ...names]}
            rows={featureRows.map((r) => [r.feature, ...r.cells, r.waves])}
            min="min-w-[64rem]"
          />
          <p className="mt-2 text-[0.8rem] text-ink-3">
            A dash ({DASH}) means the official page didn’t say, not that the app lacks it.
          </p>
        </section>

        {sections.map((s) => (
          <section key={s.id} className="mt-10" aria-labelledby={`${s.id}-h`}>
            <h2 id={`${s.id}-h`} className={infoH2}>
              {s.name}
            </h2>
            <div className={`mt-3 ${infoCard}`}>
              <p className={li}>
                <strong className="text-ink">Suits</strong> {s.suits}.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Bullets heading="Strengths" items={s.pros} />
                <Bullets heading="Where it falls short" items={s.cons} />
              </div>
              <p className="mt-3 text-[0.85rem] text-ink-2">
                {s.compare ? (
                  <>
                    <Link href={s.compare} className="text-blue underline">
                      Waves vs {s.name}
                    </Link>
                    {' · Official page: '}
                    <a href={s.link.url} rel="noopener" className="text-blue underline">
                      {s.link.label}
                    </a>
                  </>
                ) : (
                  <AttributedLink
                    href={site.appUrl}
                    kind="web"
                    placement="best-travel-waves"
                    className="font-semibold text-blue underline"
                  >
                    Try Waves free
                  </AttributedLink>
                )}
              </p>
            </div>
          </section>
        ))}

        <FaqSection faq={faq} />

        <section className="mt-10 rounded-lg bg-[#102442] px-6 py-8 text-white sm:px-9">
          <h2 className="text-2xl font-bold tracking-tight">Try Waves on your next trip</h2>
          <p className="mt-3 text-sm text-slate-200">
            Free to start. Waves is not a bank and never holds your money.
          </p>
          <StoreBadges t={t.stores} className="mt-5" />
          <AttributedLink
            href={site.appUrl}
            kind="web"
            placement="best-travel-cta"
            className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white underline underline-offset-4"
          >
            Or open the web app <ArrowRight className="h-4 w-4" />
          </AttributedLink>
        </section>

        <p className="mt-6 text-xs text-ink-3">Last checked {TRAVEL_CHECKED}</p>
        <p className="mt-2 text-[0.78rem] leading-[1.6] text-ink-3">
          {disclaimerFor(TRAVEL_CHECKED)}
        </p>
        <p className="mt-4 text-[0.9rem] text-ink-2">
          <Link href="/en/best-bill-splitting-apps" className="text-blue underline">
            Best bill splitting apps
          </Link>
          {' · '}
          <Link href="/en/compare" className="text-blue underline">
            See every comparison
          </Link>
          .
        </p>
      </article>
    </CompareShell>
  );
}
