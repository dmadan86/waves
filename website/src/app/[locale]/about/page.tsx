import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { Lede, ResourceList } from '@/components/resource-list';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { launchDate, site } from '@/lib/site';
import { orgId, organizationNode } from '@/lib/structured-data';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const title = 'What is Waves? The shared-money app, explained';
const description =
  'Waves is a free, open-source app to split bills and run household money. Who it is for, how it works offline, how we handle data and how to contact us.';

export const metadata: Metadata = socialMetadata({ title, description, path: '/about' });

const launched = new Date(launchDate).toLocaleDateString('en-GB', {
  dateStyle: 'long',
  timeZone: 'UTC',
});

const lede = [
  'Waves (openwaves.ai) is an expense-splitting and household money app. It keeps track of who paid for what in a group, splits each bill the way the group agrees, and settles up in the fewest payments by handing the amount to the payment app you already use. Waves is not a bank and never holds your money.',
  `It started on family trips, where one person always ended up typing every expense into a spreadsheet at the end of the day, and where split apps treated two families as a crowd of separate individuals. Waves lets you say an expense instead of typing it, and lets a family count as one share. It launched publicly on ${launched}.`,
];

/** Each part is one heading with its paragraphs; facts here repeat what the rest of the site says. */
const parts: { id: string; heading: string; body: string[] }[] = [
  {
    id: 'who',
    heading: 'Who it is for',
    body: [
      'Friends, trips and roommates use groups: shared bills, budgets, and a running balance of who owes whom. Families and couples use a shared space with one pot, a monthly budget and upcoming bills, where nobody owes anybody. In the phone app, everyone also gets a private Personal space for their own spending, budgets, loans and recurring bills. Small teams use the Business space for expenses, advances, daily allowance and wages, where each employee sees only their own entries.',
      'Waves runs on iPhone, Android and the web, with Apple Watch and Wear OS apps and home-screen widgets. It speaks English, Hindi, Tamil and Arabic, with Arabic laid out right to left, and works with every ISO 4217 currency.',
    ],
  },
  {
    id: 'built',
    heading: 'How it is built',
    body: [
      'Waves is offline first. Every expense is saved on your phone before anything else happens, so adding, editing and splitting never wait for the network. When you are back online the changes are sent in order, and a retry never counts an expense twice.',
      'Amounts are stored in the currency they were spent in, as whole minor units rather than decimals, so balances do not drift, and the shares of a split always add up to the total. Voice entry turns a sentence such as "paid 240 for dinner, split with Jordan and Sam" into an expense card that you check before it is saved.',
      'Waves can also be used from an AI assistant such as Claude or ChatGPT through its MCP server. The assistant sees only your data and can never move money.',
    ],
  },
  {
    id: 'open-source',
    heading: 'Open source',
    body: [
      'The whole Waves app is open source under the AGPL-3.0 license, and the code is public on GitHub. How money, data and sync are handled can be read in the code rather than taken on trust, and every change happens in a public history anyone can follow.',
    ],
  },
  {
    id: 'privacy',
    heading: 'Privacy and how Waves is paid for',
    body: [
      'We never sell data. The ledger on your device is encrypted at rest, and receipt photos in Personal stay on your device unless you back them up to your own cloud storage. The shared ledger is on our server, because that is what lets several phones agree, and it is not end-to-end encrypted. We would rather say so plainly.',
      'The Free plan is ad-supported: banner ads show on some screens, never on the settle-up screen, and they are non-personalised. Pro has no ads and raises the monthly allowances. People, expenses, currencies, splits and settling up are unlimited on Free.',
    ],
  },
];

const links = [
  {
    href: '/en/pricing',
    title: 'Pricing',
    body: 'What Free and Pro include, how credits work, and the Pro trial.',
  },
  {
    href: '/en/security',
    title: 'Security',
    body: 'How data is protected, and how to report a security problem.',
  },
  {
    href: '/en/support',
    title: 'Support',
    body: 'Help with accounts, groups, syncing and subscriptions.',
  },
  {
    href: '/en/blog',
    title: 'Blog',
    body: 'Practical guides on splitting trips, rent and bills, written by the Waves team.',
  },
];

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');
  const url = comparePageUrl('/about');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Waves', item: comparePageUrl('') },
          { '@type': 'ListItem', position: 2, name: 'About', item: url },
        ],
      },
      {
        '@type': 'AboutPage',
        '@id': `${url}#page`,
        url,
        name: title,
        description,
        inLanguage: 'en',
        about: { '@id': orgId },
      },
    ],
  };
  const h2 = 'text-[1.25rem] font-semibold tracking-[-0.02em] text-ink';

  return (
    <CompareShell t={t} jsonLd={jsonLd}>
      <article className="mx-auto max-w-3xl pt-4">
        <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-3">
          <Link href="/en" className="hover:text-ink">
            Waves
          </Link>{' '}
          <span aria-hidden="true">/</span> <span aria-current="page">About</span>
        </nav>
        <h1 className="display mt-4 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">About Waves</h1>
        <Lede paragraphs={lede} />

        {parts.map((part) => (
          <section key={part.id} aria-labelledby={part.id} className="mt-10">
            <h2 id={part.id} className={h2}>
              {part.heading}
            </h2>
            <div className="mt-3 space-y-3 text-[0.95rem] leading-[1.65] text-ink-2">
              {part.body.map((p) => (
                <p key={p.slice(0, 40)}>{p}</p>
              ))}
            </div>
          </section>
        ))}
        <p className="mt-4 text-[0.95rem]">
          <a href={site.githubUrl} className="text-blue underline">
            Read the code on GitHub
          </a>
        </p>

        <section aria-labelledby="contact" className="mt-10">
          <h2 id="contact" className={h2}>
            Contact
          </h2>
          <p className="mt-3 text-[0.95rem] leading-[1.65] text-ink-2">
            Email{' '}
            <a href={`mailto:${site.supportEmail}`} className="text-blue underline">
              {site.supportEmail}
            </a>
            . A person reads every message, and we reply within 2 business days. To report a
            security problem, use the same address with &quot;Security&quot; in the subject.
          </p>
        </section>

        <ResourceList id="more" heading="More about Waves" items={links} />
      </article>
    </CompareShell>
  );
}
