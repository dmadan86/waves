import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { comparePageUrl } from '@/components/compare-page';
import { DownloadBanner } from '@/components/download-banner';
import { FaqSection, infoCard, infoH2, infoPageJsonLd } from '@/components/info-page';
import { PricingHero } from '@/components/pricing-hero';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { competitors } from '@/content/competitors';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { proTrialDays, receiptScans as SCAN, usdPlans, voiceCommands } from '@/lib/plans';
import { site } from '@/lib/site';
import { appNode } from '@/lib/structured-data';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const { monthly, yearly } = usdPlans.pro;
const saving = Math.round((1 - yearly / (monthly * 12)) * 100);
const title = `Waves pricing: free, or Pro at $${monthly} a month`;
const description = `Waves costs $0 on the Free plan, with unlimited people, expenses and splits. Pro is $${monthly} a month or $${yearly} a year in the US, with a ${proTrialDays}-day trial and no card.`;

export const metadata: Metadata = socialMetadata({ title, description, path: '/pricing' });

/** The group-limit wording lives in one place (the Waves cell on the compare pages); show it, do not retype it. */
const freeLimits = competitors[0].rows.find((r) => r.feature === 'Free plan limits')
  ?.waves as string;

const rows: [string, string, string][] = [
  [
    'Price',
    '$0, with ads',
    `$${usdPlans.pro.monthly} a month or $${usdPlans.pro.yearly} a year in the US; other countries are priced in your app store`,
  ],
  ['People, expenses, currencies, splits', 'Unlimited', 'Unlimited'],
  ['Settling up', 'Unlimited', 'Unlimited'],
  ['Ads', 'Banner ads on some screens, never on the settle-up screen', 'None'],
  [
    'AI voice commands',
    `${voiceCommands.free} a month, then 1 credit each`,
    `${voiceCommands.pro} a month`,
  ],
  ['Receipt scans', `${SCAN.free} a month, then 2 credits each`, `${SCAN.pro} a month`],
  ['Screenshot imports', 'Not included', '100 a month'],
  ['Bank statement import', 'A preview only', 'Up to 30 a month'],
];

const faq = [
  {
    q: 'Is Waves really free?',
    a: `Yes. People, expenses, currencies, splits and settling up are unlimited on Free, and the Free plan never expires. Free is ad-supported. A few extras use credits, which you earn by watching a short ad or inviting a friend.`,
  },
  {
    q: 'Do I need a card to try Pro?',
    a: `No. New accounts get ${proTrialDays} days of Pro free, with no card needed. After the trial you stay on Free.`,
  },
  {
    q: 'Is the yearly plan cheaper?',
    a: `Yes. In the US, $${yearly} a year works out at about $${(yearly / 12).toFixed(2)} a month, ${saving}% less than paying $${monthly} each month.`,
  },
  {
    q: 'How much does Waves cost?',
    a: `The Free plan is $0. In the US, Pro is $${usdPlans.pro.monthly} a month or $${usdPlans.pro.yearly} a year. In other countries the app store shows your local price. You subscribe from inside the app.`,
  },
  {
    q: 'What are credits?',
    a: 'Credits pay for the extras on Free: AI voice commands after the first 10 each month, receipt scans after the first 20 each month, and the group limit described above. They do not expire, and you hold them in one wallet.',
  },
  {
    q: 'How do I earn credits?',
    a: 'Watch a short ad for 6 credits (you can hold up to 30), or invite a friend: you each get 50 credits once they join and add their first shared expense.',
  },
  {
    q: 'Does Pro have ads?',
    a: 'Pro has no ads, and the ad-for-credits offer is for the Free plan only. Pro includes 100 AI voice commands and 300 receipt scans a month.',
  },
  {
    q: 'Does Waves hold or move my money?',
    a: 'No. Waves is not a bank. Settling up shows who pays whom and the exact amount, and you pay in an app you already use.',
  },
];

export default async function PricingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');

  const jsonLd = infoPageJsonLd({ name: 'Pricing', path: '/pricing' }, faq, [
    appNode({
      description,
      url: comparePageUrl('/pricing'),
      priceCurrency: 'USD',
    }),
  ]);
  const h2 = infoH2;
  const card = infoCard;

  return (
    <>
      <script
        type="application/ld+json"
        // Our own copy, not user input.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <SiteHeader locale="en" nav={t.nav} appUrl={site.appUrl} anchorBase="/en" onDark />
      <main id="main" tabIndex={-1} className="on-light bg-[#f1f2f7] pb-14 text-ink">
        <PricingHero />
        <article className="mx-auto max-w-3xl px-5 sm:px-8">
          <section aria-labelledby="answer-h">
            <h2 id="answer-h" className={h2}>
              How much does Waves cost?
            </h2>
            <p className="mt-3 text-base leading-relaxed text-ink-2">
              Waves is free to use, with unlimited people, expenses, currencies and splits. Pro
              costs ${monthly} a month or ${yearly} a year in the US. It removes ads and raises the
              monthly voice and receipt scan allowances. Other countries see a local price in their
              app store.
            </p>
          </section>

          <section className="mt-10" aria-labelledby="table-h">
            <h2 id="table-h" className={h2}>
              Free and Pro
            </h2>
            <div className="mt-3 overflow-x-auto rounded-xl shadow-[var(--w-shadow-sm)]">
              <table className="w-full min-w-[34rem] border-collapse bg-surface text-left text-[0.9rem]">
                <thead>
                  <tr className="border-b border-line text-ink">
                    <th scope="col" className="px-4 py-3 font-semibold">
                      &nbsp;
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Free
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Pro
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([name, free, pro]) => (
                    <tr key={name} className="border-b border-line last:border-0 align-top">
                      <th scope="row" className="px-4 py-3 font-medium text-ink">
                        {name}
                      </th>
                      <td className="px-4 py-3 text-ink-2">{free}</td>
                      <td className="px-4 py-3 text-ink-2">{pro}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[0.85rem] leading-relaxed text-ink-2">
              Pro also works on up to 3 devices.
            </p>
          </section>

          <section className="mt-10" aria-labelledby="uses-h">
            <h2 id="uses-h" className={h2}>
              What uses credits
            </h2>
            <p className="mt-3 text-[0.9rem] leading-[1.6] text-ink-2">
              Credits are part of the Free plan. You only spend them after the free allowance for
              the month is used up.
            </p>
            <ul className="mt-3 space-y-3">
              <li className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">AI voice commands</h3>
                <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">
                  {voiceCommands.free} a month are free. After that, each command is 1 credit.
                </p>
              </li>
              <li className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">Receipt scans</h3>
                <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">
                  {SCAN.free} a month are free. After that, each scan is 2 credits.
                </p>
              </li>
              <li className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">Groups</h3>
                <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{freeLimits}.</p>
              </li>
            </ul>
          </section>

          <section className="mt-10" aria-labelledby="earn-h">
            <h2 id="earn-h" className={h2}>
              How you earn credits
            </h2>
            <ul className="mt-3 space-y-3">
              <li className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">Watch a short ad</h3>
                <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">
                  Each one is worth 6 credits, and you can hold up to 30. It is always your choice:
                  nothing is forced. The ads are non-personalised, are never shown on the settle-up
                  screen, and are for Free accounts only, not Pro or the Pro trial.
                </p>
              </li>
              <li className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">Invite a friend</h3>
                <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">
                  You each get 50 credits when your friend joins as a new user and adds their first
                  expense in a group of two or more people. You can be paid for up to 10 friends.
                </p>
              </li>
            </ul>
          </section>

          <section className="mt-10" aria-labelledby="trial-h">
            <h2 id="trial-h" className={h2}>
              The Pro trial
            </h2>
            <p className="mt-3 text-[0.9rem] leading-[1.6] text-ink-2">
              Every new account gets {proTrialDays} days of Pro free, with no card needed. There are
              no ads during the trial. When it ends you stay on Free. Prices are shown in your app
              store, and you subscribe from inside the app.
            </p>
          </section>

          <FaqSection faq={faq} />

          <p className="mt-8 text-[0.9rem] text-ink-2">
            Want to see how this compares?{' '}
            <Link href="/en/compare" className="text-blue underline">
              Compare Waves with other apps
            </Link>
            .
          </p>
        </article>
      </main>
      <DownloadBanner t={t.cta} stores={t.stores} />
      <SiteFooter locale="en" t={t.footer} legal={t.legal} appUrl={site.appUrl} anchorBase="/en" />
    </>
  );
}
